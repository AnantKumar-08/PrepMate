/**
 * Join class names. Accepts strings, arrays and truthy-key objects.
 */
export function cn(...inputs) {
  const out = [];
  for (const item of inputs.flat(Infinity)) {
    if (!item) continue;
    if (typeof item === "string") {
      out.push(item);
    } else if (typeof item === "object") {
      for (const [key, value] of Object.entries(item)) {
        if (value) out.push(key);
      }
    }
  }
  return out.join(" ");
}

/**
 * Return true only for same-origin, absolute in-app paths.
 * Used before redirecting to a `next` query parameter.
 */
export function safeNextPath(value, fallback = "/dashboard") {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return fallback;
  }
  return value;
}
