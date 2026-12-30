import { z } from "zod";
import { nullableUuid, optionalText, uuid } from "@/lib/validation/common";

const tagsSchema = z
  .array(z.string().trim().max(30, "Use 30 characters or fewer per tag."))
  .max(10, "Use 10 tags or fewer.")
  .optional()
  .default([])
  .transform((tags) => {
    const seen = new Set();
    const out = [];
    for (const tag of tags) {
      if (!tag) continue;
      const key = tag.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(tag);
    }
    return out;
  });

const noteFields = {
  goal_id: nullableUuid("Goal not found."),
  subject_id: nullableUuid("Subject not found."),
  topic_id: nullableUuid("Topic not found."),
  title: z
    .string({ error: "Enter a title." })
    .trim()
    .min(1, "Enter a title.")
    .max(200, "Use 200 characters or fewer."),
  content: optionalText(20000, "Use 20000 characters or fewer."),
  tags: tagsSchema,
};

export const noteCreateSchema = z.object(noteFields);

export const noteUpdateSchema = z.object({
  id: uuid("Note not found."),
  ...noteFields,
});

export const notePinSchema = z.object({
  id: uuid("Note not found."),
  pinned: z.boolean(),
});

export const noteIdSchema = z.object({
  id: uuid("Note not found."),
});

const bookmarkFields = {
  goal_id: nullableUuid("Goal not found."),
  subject_id: nullableUuid("Subject not found."),
  topic_id: nullableUuid("Topic not found."),
  title: z
    .string({ error: "Enter a title." })
    .trim()
    .min(1, "Enter a title.")
    .max(200, "Use 200 characters or fewer."),
  url: z
    .string({ error: "Enter a link." })
    .trim()
    .min(1, "Enter a link.")
    .max(2000, "Use 2000 characters or fewer.")
    .regex(/^https?:\/\//i, "Enter a link that starts with http:// or https://."),
  description: optionalText(2000, "Use 2000 characters or fewer."),
  tags: tagsSchema,
};

export const bookmarkCreateSchema = z.object(bookmarkFields);

export const bookmarkUpdateSchema = z.object({
  id: uuid("Bookmark not found."),
  ...bookmarkFields,
});

export const bookmarkIdSchema = z.object({
  id: uuid("Bookmark not found."),
});
