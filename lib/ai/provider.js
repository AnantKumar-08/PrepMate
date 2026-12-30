import "server-only";

/**
 * AI provider layer (server only).
 *
 * One shared interface: generateJson() and generateText().
 * Each provider has its own request and response format behind it:
 *   openai    -> Chat Completions API
 *   gemini    -> Google AI Studio generateContent API
 *   anthropic -> Messages API
 *   groq      -> Groq Chat Completions API (OpenAI-compatible)
 *
 * Keys are read from server environment variables only. They never reach the
 * browser and are never logged.
 */

export const AI_PROVIDERS = ["openai", "gemini", "anthropic", "groq"];

export const AI_PROVIDER_LABELS = {
  openai: "OpenAI",
  gemini: "Google Gemini",
  anthropic: "Anthropic Claude",
  groq: "Groq",
};

const TIMEOUT_MS = 120000;

function normalizeEnvValue(value) {
  return String(value ?? "").trim();
}

/**
 * Read AI settings from the server environment (or a passed object).
 * Returns { ok: true, provider, apiKey, model, label } or
 *         { ok: false, code: "ai_not_configured", message }.
 */
export function getAiSettings(env = process.env) {
  const provider = normalizeEnvValue(env.AI_PROVIDER).toLowerCase();
  const apiKey = normalizeEnvValue(env.AI_API_KEY);
  const model = normalizeEnvValue(env.AI_MODEL);

  if (provider && !AI_PROVIDERS.includes(provider)) {
    return {
      ok: false,
      code: "ai_not_configured",
      provider,
      model,
      message:
        "AI_PROVIDER must be openai, gemini, anthropic or groq. Check .env.local and restart the server.",
    };
  }

  const missing = [];
  if (!provider) missing.push("AI_PROVIDER");
  if (!apiKey) missing.push("AI_API_KEY");
  if (!model) missing.push("AI_MODEL");

  if (missing.length > 0) {
    return {
      ok: false,
      code: "ai_not_configured",
      provider,
      model,
      message:
        `AI analysis is not configured. Add ${missing.join(", ")} to .env.local and restart the server. ` +
        "You can still upload a PDF and build the checklist by hand.",
    };
  }

  return { ok: true, provider, apiKey, model, label: AI_PROVIDER_LABELS[provider] };
}

export function isAiConfigured(env = process.env) {
  return getAiSettings(env).ok;
}

/** Public (non-secret) AI info that is safe to pass to a page component. */
export function getAiPublicInfo(env = process.env) {
  const settings = getAiSettings(env);
  if (!settings.ok) {
    return {
      configured: false,
      provider: null,
      providerLabel: null,
      model: null,
      message: settings.message,
    };
  }
  return {
    configured: true,
    provider: settings.provider,
    providerLabel: settings.label,
    model: settings.model,
    message: "",
  };
}

// ---------------------------------------------------------------------------
// Provider-specific request and response formats
// ---------------------------------------------------------------------------

function buildProviderRequest(settings, { system, user, json }) {
  const { provider, apiKey, model } = settings;

  if (provider === "openai" || provider === "groq") {
    const body = {
      model,
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    };
    if (json) body.response_format = { type: "json_object" };
    return {
      url:
        provider === "groq"
          ? "https://api.groq.com/openai/v1/chat/completions"
          : "https://api.openai.com/v1/chat/completions",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${apiKey}`,
      },
      body,
    };
  }

  if (provider === "gemini") {
    const cleanModel = model.replace(/^models\//, "");
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: user }] }],
      generationConfig: json
        ? { responseMimeType: "application/json", temperature: 0.1 }
        : { temperature: 0.2 },
    };
    return {
      url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        cleanModel,
      )}:generateContent`,
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body,
    };
  }

  // anthropic
  const body = {
    model,
    max_tokens: json ? 8192 : 2048,
    system,
    messages: [{ role: "user", content: user }],
  };
  return {
    url: "https://api.anthropic.com/v1/messages",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": "2023-06-01",
    },
    body,
  };
}

function readProviderText(provider, data) {
  if (provider === "openai" || provider === "groq") {
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content === "string") return content;
    if (Array.isArray(content)) {
      return content
        .map((part) => (typeof part?.text === "string" ? part.text : ""))
        .join("");
    }
    return "";
  }
  if (provider === "gemini") {
    const parts = data?.candidates?.[0]?.content?.parts;
    if (Array.isArray(parts)) {
      return parts.map((part) => (typeof part?.text === "string" ? part.text : "")).join("");
    }
    return "";
  }
  if (provider === "anthropic") {
    if (Array.isArray(data?.content)) {
      return data.content
        .map((block) => (block?.type === "text" && typeof block.text === "string" ? block.text : ""))
        .join("");
    }
    return "";
  }
  return "";
}

function providerEmptyReason(provider, data) {
  if (provider === "openai" || provider === "groq") return data?.choices?.[0]?.finish_reason || "";
  if (provider === "gemini") {
    return data?.promptFeedback?.blockReason || data?.candidates?.[0]?.finishReason || "";
  }
  if (provider === "anthropic") return data?.stop_reason || "";
  return "";
}

function describeHttpError(provider, status, bodyText) {
  const label = AI_PROVIDER_LABELS[provider] ?? provider;
  let detail = "";
  try {
    const parsed = JSON.parse(bodyText);
    detail = parsed?.error?.message || parsed?.message || parsed?.error?.status || "";
    if (Array.isArray(parsed?.error?.details)) {
      const first = parsed.error.details.find((item) => typeof item?.message === "string");
      if (!detail && first) detail = first.message;
    }
  } catch {
    // Not JSON. Leave detail empty.
  }
  detail = String(detail).replace(/\s+/g, " ").slice(0, 240);

  if (status === 401 || status === 403) {
    return {
      code: "ai_auth_failed",
      message: `${label} rejected the API key. Check AI_API_KEY in .env.local and restart the server.`,
    };
  }
  if (status === 404) {
    return {
      code: "ai_model_not_found",
      message: `${label} could not find the model. Check AI_MODEL in .env.local.${detail ? ` Provider message: ${detail}` : ""}`,
    };
  }
  if (status === 429) {
    return {
      code: "ai_rate_limited",
      message: `${label} is rate limiting requests or the account has no credit left. Wait a moment and try again.${detail ? ` Provider message: ${detail}` : ""}`,
    };
  }
  if (status === 400 || status === 422) {
    return {
      code: "ai_bad_request",
      message: `${label} rejected the request.${detail ? ` Provider message: ${detail}` : " Check AI_MODEL in .env.local."}`,
    };
  }
  if (status >= 500) {
    return {
      code: "ai_unavailable",
      message: `${label} is having a problem right now. Try again in a moment.`,
    };
  }
  return {
    code: "ai_request_failed",
    message: `${label} returned an error (${status}).${detail ? ` Provider message: ${detail}` : " Try again."}`,
  };
}

async function requestProvider(settings, { system, user, json }) {
  const { url, headers, body } = buildProviderRequest(settings, { system, user, json });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  let bodyText = "";
  try {
    response = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    bodyText = await response.text();
  } catch (error) {
    if (error?.name === "AbortError") {
      return {
        ok: false,
        code: "ai_timeout",
        message: "The AI provider took too long to answer. Try again.",
      };
    }
    console.error("[ai] network error:", error?.message || "unknown error");
    return {
      ok: false,
      code: "ai_network",
      message: "Could not reach the AI provider. Check your internet connection and try again.",
    };
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    console.error("[ai] provider error:", settings.provider, response.status);
    return { ok: false, ...describeHttpError(settings.provider, response.status, bodyText) };
  }

  let data;
  try {
    data = JSON.parse(bodyText);
  } catch {
    return {
      ok: false,
      code: "ai_bad_response",
      message: "The AI provider returned a response PrepTrack could not read. Try again.",
    };
  }

  const text = readProviderText(settings.provider, data).trim();
  if (!text) {
    const reason = providerEmptyReason(settings.provider, data);
    if (reason === "MAX_TOKENS" || reason === "length") {
      return {
        ok: false,
        code: "ai_truncated",
        message:
          "The AI answer was cut off before it finished. Try again, or upload a shorter PDF.",
      };
    }
    return {
      ok: false,
      code: "ai_empty_response",
      message: reason
        ? `The AI provider returned an empty answer (${reason}). Try again.`
        : "The AI provider returned an empty answer. Try again.",
    };
  }

  return { ok: true, text, provider: settings.provider, model: settings.model };
}

/**
 * Ask the configured provider for a JSON answer.
 * Returns { ok: true, text, provider, model } or { ok: false, code, message }.
 */
export async function generateJson({ system, user, env } = {}) {
  const settings = getAiSettings(env);
  if (!settings.ok) return settings;
  if (!system || !user) {
    return { ok: false, code: "ai_bad_request", message: "The AI request is missing text." };
  }
  return requestProvider(settings, { system: String(system), user: String(user), json: true });
}

/**
 * Ask the configured provider for plain text.
 * Returns { ok: true, text, provider, model } or { ok: false, code, message }.
 */
export async function generateText({ system, user, env } = {}) {
  const settings = getAiSettings(env);
  if (!settings.ok) return settings;
  if (!user) {
    return { ok: false, code: "ai_bad_request", message: "The AI request is missing text." };
  }
  return requestProvider(settings, {
    system: String(system ?? ""),
    user: String(user),
    json: false,
  });
}

/**
 * Pull a JSON object out of a model answer. Handles code fences and text
 * around the object. Throws when no valid JSON object can be found.
 */
export function extractJsonFromText(raw) {
  if (typeof raw !== "string") throw new Error("empty response");
  let text = raw.replace(/^\uFEFF/, "").trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) text = fenced[1].trim();

  try {
    return JSON.parse(text);
  } catch {
    // Try the substring between the first and last braces.
  }

  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start !== -1 && end > start) {
    return JSON.parse(text.slice(start, end + 1));
  }
  throw new Error("no JSON object found");
}
