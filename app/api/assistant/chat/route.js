import { createClient, getClaims } from "@/lib/supabase/server";
import { loadAssistantSnapshot } from "@/lib/data/assistant";
import { assistantChatSchema } from "@/lib/validation/assistant";
import { getAiSettings } from "@/lib/ai/provider";
import { askAssistant } from "@/lib/ai/assistant";
import { todayString } from "@/lib/goals/duration";

export const runtime = "nodejs";

function json(body, status = 200) {
  return Response.json(body, { status });
}

function statusForCode(code) {
  if (code === "ai_not_configured") return 503;
  if (code === "ai_rate_limited") return 429;
  return 502;
}

/**
 * Ask the AI Study Assistant one question.
 *
 * 1. Checks the session.
 * 2. Validates the message and earlier chat with Zod.
 * 3. Checks the server-side AI settings.
 * 4. Loads the signed-in user's own data and sends only a compact summary
 *    with the recent chat. No account details or database ids are sent.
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
    return json(
      { ok: false, code: "unauthorized", message: "Sign in to use the study assistant." },
      401,
    );
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 100000) {
    return json(
      { ok: false, code: "payload_too_large", message: "The message is too long." },
      413,
    );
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

  const parsed = assistantChatSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      {
        ok: false,
        code: "invalid_request",
        message: parsed.error.issues[0]?.message || "Type a question and try again.",
      },
      400,
    );
  }

  const settings = getAiSettings();
  if (!settings.ok) {
    return json({ ok: false, code: "ai_not_configured", message: settings.message }, 503);
  }

  const snapshotRes = await loadAssistantSnapshot(supabase, userId);
  if (snapshotRes.error || !snapshotRes.data) {
    return json(
      { ok: false, code: "server_error", message: "Could not load your study data. Try again." },
      500,
    );
  }

  const result = await askAssistant({
    snapshot: snapshotRes.data,
    message: parsed.data.message,
    history: parsed.data.history,
    today: todayString(),
  });
  if (!result.ok) {
    return json(
      {
        ok: false,
        code: result.code || "ai_error",
        message: result.message || "The assistant could not answer. Try again.",
      },
      statusForCode(result.code),
    );
  }

  return json({
    ok: true,
    reply: result.text,
    provider: result.provider,
    model: result.model,
  });
}
