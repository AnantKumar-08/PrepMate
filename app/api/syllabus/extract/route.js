import { revalidatePath } from "next/cache";
import { createClient, getClaims } from "@/lib/supabase/server";
import { fetchOwned } from "@/lib/server/ownership";
import { replaceSyllabusStructure } from "@/lib/server/syllabus";
import { extractSyllabusSchema } from "@/lib/validation/syllabus";
import { getAiSettings } from "@/lib/ai/provider";
import { analyzeSyllabusText } from "@/lib/ai/syllabus-extractor";

export const runtime = "nodejs";

function json(body, status = 200) {
  return Response.json(body, { status });
}

function statusForCode(code) {
  if (code === "ai_not_configured") return 503;
  if (code === "ai_rate_limited") return 429;
  if (code === "ai_invalid_output" || code === "ai_empty_structure") return 422;
  if (code === "ai_auth_failed") return 502;
  return 502;
}

/**
 * Run AI syllabus analysis on a draft syllabus.
 *
 * Secure server-side route: the API key stays on the server, the student must
 * confirm consent, only the extracted text (never the PDF) is sent, and the
 * model answer is validated with Zod before the checklist is replaced.
 */
export async function POST(request) {
  const supabase = await createClient();
  if (!supabase) {
    return json(
      {
        ok: false,
        code: "not_configured",
        message: "Supabase is not configured. Add your keys to .env.local and restart the server.",
      },
      500,
    );
  }
  const claims = await getClaims(supabase);
  const userId = claims?.sub;
  if (!userId) {
    return json({ ok: false, code: "unauthorized", message: "Sign in to analyze a syllabus." }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json(
      { ok: false, code: "bad_request", message: "The request could not be read. Try again." },
      400,
    );
  }

  const parsed = extractSyllabusSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      {
        ok: false,
        code: "invalid_request",
        message: parsed.error.issues[0]?.message || "Check the request and try again.",
      },
      400,
    );
  }
  const { id } = parsed.data;

  const existing = await fetchOwned(
    supabase,
    "syllabuses",
    id,
    userId,
    "id, title, exam_name, status, extracted_text",
  );
  if (existing.error) {
    return json(
      { ok: false, code: "server_error", message: "Could not load the syllabus. Try again." },
      500,
    );
  }
  if (!existing.row) {
    return json({ ok: false, code: "not_found", message: "Syllabus not found." }, 404);
  }
  if (existing.row.status === "approved") {
    return json(
      {
        ok: false,
        code: "already_approved",
        message:
          "This syllabus is already approved. Edit the checklist by hand, or upload the PDF again to replace it.",
      },
      409,
    );
  }
  const extractedText = existing.row.extracted_text ?? "";
  if (extractedText.trim().length < 40) {
    return json(
      {
        ok: false,
        code: "no_text",
        message:
          "This syllabus has no extracted text to analyze. Upload a text-based PDF, or add topics by hand.",
      },
      422,
    );
  }

  const settings = getAiSettings();
  if (!settings.ok) {
    return json({ ok: false, code: "ai_not_configured", message: settings.message }, 503);
  }

  const result = await analyzeSyllabusText({ text: extractedText });
  if (!result.ok) {
    return json(
      {
        ok: false,
        code: result.code || "ai_error",
        message: result.message || "AI analysis failed. Try again.",
      },
      statusForCode(result.code),
    );
  }

  const replaced = await replaceSyllabusStructure(supabase, userId, id, result.analysis);
  if (!replaced.ok) {
    return json(
      { ok: false, code: "save_failed", message: replaced.message || "Could not save the checklist." },
      500,
    );
  }

  const notes = result.analysis.ambiguous_notes ?? [];
  const { error: updateError } = await supabase
    .from("syllabuses")
    .update({
      exam_name: existing.row.exam_name || result.analysis.exam || null,
      extraction_confidence: result.analysis.extraction_confidence ?? null,
      analysis_notes: notes,
      ai_provider: result.provider,
      ai_model: result.model,
      analyzed_at: new Date().toISOString(),
      status: "draft",
    })
    .eq("id", id)
    .eq("user_id", userId);
  if (updateError) {
    console.error("[syllabus] extract details update failed:", updateError.code, updateError.message);
    return json(
      {
        ok: false,
        code: "save_failed",
        message:
          "The topics were extracted, but the analysis details could not be saved. Reload the page to check.",
      },
      500,
    );
  }

  revalidatePath("/syllabus");
  revalidatePath(`/syllabus/${id}`);

  return json({
    ok: true,
    exam: result.analysis.exam ?? null,
    counts: result.counts,
    provider: result.provider,
    model: result.model,
    truncatedText: result.truncatedText,
    textCharsSent: result.textCharsSent,
    textLength: result.textLength,
    notes,
  });
}
