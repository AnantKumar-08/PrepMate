import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { createClient, getClaims } from "@/lib/supabase/server";
import { fetchOwned } from "@/lib/server/ownership";
import { isUuid } from "@/lib/validation/common";
import {
  extractPdfText,
  hashPdfText,
  MAX_PDF_BYTES,
  validatePdfFile,
} from "@/lib/pdf/extract";

export const runtime = "nodejs";

const STATUS_BY_CODE = {
  too_large: 413,
  scanned_pdf: 422,
  corrupt_pdf: 422,
  password_protected: 422,
  empty_pdf: 422,
  too_many_pages: 422,
  extraction_failed: 500,
};

function json(body, status = 200) {
  return Response.json(body, { status });
}

function cleanField(value, max = 150) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

function titleFromFileName(name) {
  const base = String(name ?? "")
    .replace(/\.[^.]+$/, "")
    .replace(/[_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleanField(base, 150);
}

async function removeStoredFile(supabase, path) {
  if (!path) return;
  try {
    await supabase.storage.from("syllabi").remove([path]);
  } catch {
    // Best effort: an orphaned private file is harmless.
  }
}

/**
 * Upload a syllabus PDF.
 *
 * Order: auth -> field checks -> file validation (extension, MIME, size,
 * signature) -> private storage upload -> pdfjs text extraction -> duplicate
 * check (hash of the text) -> database row. The PDF is stored at
 * syllabi/{userId}/{fileId}.pdf and is never public.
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
    return json({ ok: false, code: "unauthorized", message: "Sign in to upload a syllabus." }, 401);
  }

  let form;
  try {
    form = await request.formData();
  } catch {
    return json(
      { ok: false, code: "bad_request", message: "The upload could not be read. Try again." },
      400,
    );
  }

  const file = form.get("file");
  if (!file || typeof file.arrayBuffer !== "function") {
    return json({ ok: false, code: "missing_file", message: "Pick a PDF file to upload." }, 400);
  }
  if (typeof file.size === "number" && file.size > MAX_PDF_BYTES) {
    return json(
      {
        ok: false,
        code: "too_large",
        message: "This PDF is larger than 15 MB. Reduce the file size and upload it again.",
      },
      413,
    );
  }

  let buffer;
  try {
    buffer = Buffer.from(await file.arrayBuffer());
  } catch {
    return json(
      { ok: false, code: "bad_request", message: "The file could not be read. Try again." },
      400,
    );
  }

  const validation = validatePdfFile({
    name: file.name,
    type: file.type,
    size: buffer.length,
    buffer,
  });
  if (!validation.ok) {
    return json(
      { ok: false, code: validation.code, message: validation.message },
      validation.code === "too_large" ? 413 : 400,
    );
  }

  // Optional goal link. The goal must belong to the signed-in user.
  const rawGoalId = cleanField(form.get("goal_id"), 64);
  let goalId = null;
  if (rawGoalId) {
    if (!isUuid(rawGoalId)) {
      return json({ ok: false, code: "invalid_goal", message: "Pick one of your own goals." }, 400);
    }
    const goal = await fetchOwned(supabase, "academic_goals", rawGoalId, userId, "id");
    if (goal.error) {
      return json(
        { ok: false, code: "server_error", message: "Could not check the selected goal. Try again." },
        500,
      );
    }
    if (!goal.row) {
      return json({ ok: false, code: "invalid_goal", message: "Pick one of your own goals." }, 400);
    }
    goalId = rawGoalId;
  }

  // Optional replace: the existing syllabus must belong to the user, and the
  // replace must be confirmed by the student.
  const rawReplaceId = cleanField(form.get("replace_id"), 64);
  const confirmReplace = ["1", "true", "on"].includes(
    String(form.get("confirm_replace") ?? "").toLowerCase(),
  );
  let replaceRow = null;
  if (rawReplaceId) {
    if (!isUuid(rawReplaceId)) {
      return json({ ok: false, code: "not_found", message: "Syllabus not found." }, 404);
    }
    const existing = await fetchOwned(
      supabase,
      "syllabuses",
      rawReplaceId,
      userId,
      "id, title, goal_id, source_file_path, status",
    );
    if (existing.error) {
      return json(
        {
          ok: false,
          code: "server_error",
          message: "Could not load the existing syllabus. Try again.",
        },
        500,
      );
    }
    if (!existing.row) {
      return json({ ok: false, code: "not_found", message: "Syllabus not found." }, 404);
    }
    if (!confirmReplace) {
      return json(
        {
          ok: false,
          code: "replace_not_confirmed",
          message: "Confirm that you want to replace the existing syllabus.",
        },
        400,
      );
    }
    replaceRow = existing.row;
  }

  // Text extraction. Scanned or corrupt PDFs are rejected here, before any
  // file is stored and before any row is created.
  const extraction = await extractPdfText(buffer);
  if (!extraction.ok) {
    return json(
      { ok: false, code: extraction.code, message: extraction.message },
      STATUS_BY_CODE[extraction.code] ?? 422,
    );
  }

  // Duplicate detection: same normalized text as an existing syllabus.
  const contentHash = hashPdfText(extraction.text);
  let duplicateQuery = supabase
    .from("syllabuses")
    .select("id, title, exam_name, status, updated_at")
    .eq("user_id", userId)
    .eq("content_hash", contentHash)
    .in("status", ["draft", "approved"])
    .order("created_at", { ascending: false })
    .limit(3);
  if (replaceRow) duplicateQuery = duplicateQuery.neq("id", replaceRow.id);
  const { data: duplicates, error: duplicateError } = await duplicateQuery;
  if (duplicateError) {
    console.error("[syllabus] duplicate check failed:", duplicateError.code, duplicateError.message);
    return json(
      { ok: false, code: "server_error", message: "Could not check for duplicates. Try again." },
      500,
    );
  }
  if (duplicates && duplicates.length > 0) {
    return json(
      {
        ok: false,
        code: "duplicate",
        message: "This syllabus already exists in your library.",
        duplicate: duplicates[0],
      },
      409,
    );
  }

  // Private storage: syllabi/{userId}/{fileId}.pdf
  const storagePath = `${userId}/${randomUUID()}.pdf`;
  const { error: uploadError } = await supabase.storage.from("syllabi").upload(storagePath, buffer, {
    contentType: "application/pdf",
    upsert: false,
    cacheControl: "private, max-age=0",
  });
  if (uploadError) {
    console.error("[syllabus] storage upload failed:", uploadError.message);
    return json(
      {
        ok: false,
        code: "storage_error",
        message:
          "Could not store the PDF in private storage. Check that SQL migration 0004 was run and try again.",
      },
      500,
    );
  }

  const providedTitle = cleanField(form.get("title"));
  const title = replaceRow
    ? providedTitle || replaceRow.title
    : providedTitle || titleFromFileName(file.name) || "Untitled syllabus";
  const pageCount = extraction.pageCount;
  const textLength = extraction.text.length;

  let saved = null;

  if (replaceRow) {
    // Replace the same syllabus row so goals stay linked to it. The old
    // checklist is cleared; goal topics and tasks keep their history.
    const { data: updated, error: updateError } = await supabase
      .from("syllabuses")
      .update({
        title,
        exam_name: null,
        goal_id: goalId ?? replaceRow.goal_id ?? null,
        source_file_path: storagePath,
        source_file_name: validation.fileName,
        source_file_size: buffer.length,
        content_hash: contentHash,
        extracted_text: extraction.text,
        page_count: pageCount,
        extraction_confidence: null,
        analysis_notes: [],
        ai_provider: null,
        ai_model: null,
        analyzed_at: null,
        status: "draft",
      })
      .eq("id", replaceRow.id)
      .eq("user_id", userId)
      .select("id, title, status")
      .maybeSingle();

    if (updateError || !updated) {
      console.error(
        "[syllabus] replace update failed:",
        updateError?.code,
        updateError?.message,
      );
      await removeStoredFile(supabase, storagePath);
      return json(
        {
          ok: false,
          code: "server_error",
          message:
            "Could not replace the syllabus. Check that SQL migration 0006 was run, then try again.",
        },
        500,
      );
    }

    const { error: clearError } = await supabase
      .from("syllabus_subjects")
      .delete()
      .eq("syllabus_id", replaceRow.id)
      .eq("user_id", userId);
    if (clearError) {
      console.error("[syllabus] replace clear failed:", clearError.code, clearError.message);
    }
    if (replaceRow.source_file_path && replaceRow.source_file_path !== storagePath) {
      await removeStoredFile(supabase, replaceRow.source_file_path);
    }
    saved = updated;
  } else {
    const { data: inserted, error: insertError } = await supabase
      .from("syllabuses")
      .insert({
        user_id: userId,
        title,
        exam_name: null,
        goal_id: goalId,
        source_file_path: storagePath,
        source_file_name: validation.fileName,
        source_file_size: buffer.length,
        content_hash: contentHash,
        extracted_text: extraction.text,
        page_count: pageCount,
        extraction_confidence: null,
        analysis_notes: [],
        status: "draft",
      })
      .select("id, title, status")
      .single();

    if (insertError || !inserted) {
      console.error("[syllabus] upload insert failed:", insertError?.code, insertError?.message);
      await removeStoredFile(supabase, storagePath);
      return json(
        {
          ok: false,
          code: "server_error",
          message:
            "Could not save the syllabus. Check that SQL migration 0006 was run, then try again.",
        },
        500,
      );
    }
    saved = inserted;
  }

  revalidatePath("/syllabus");

  return json(
    {
      ok: true,
      replaced: Boolean(replaceRow),
      syllabus: {
        id: saved.id,
        title: saved.title,
        status: saved.status,
        pageCount,
        textLength,
      },
    },
    replaceRow ? 200 : 201,
  );
}
