import { z } from "zod";
import { isValidDateString } from "@/lib/goals/duration";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === "string" && UUID_RE.test(value);
}

/** Trimmed optional text that defaults to "". */
export function optionalText(max, message) {
  return z.string().trim().max(max, message).optional().default("");
}

/** A required 'yyyy-MM-dd' date string that is a real calendar date. */
export function dateString(message = "Use a valid date.") {
  return z
    .string({ error: message })
    .trim()
    .refine((value) => isValidDateString(value), message);
}

export function uuid(message = "Invalid reference.") {
  return z
    .string({ error: message })
    .trim()
    .regex(UUID_RE, message);
}

/** A numeric id that may be empty (stored as NULL). Forms send "" or null. */
export function nullableUuid(message = "Invalid reference.") {
  return z
    .union([uuid(message), z.literal(""), z.null()])
    .optional()
    .transform((value) => (value ? value : null));
}

/** A 'yyyy-MM-dd' date that may be empty (stored as NULL). */
export function nullableDateString(message = "Use a valid date.") {
  return z
    .union([dateString(message), z.literal(""), z.null()])
    .optional()
    .transform((value) => (value ? value : null));
}
