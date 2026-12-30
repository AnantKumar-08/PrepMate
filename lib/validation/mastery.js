import { z } from "zod";
import { nullableDateString, optionalText, uuid } from "@/lib/validation/common";

function countField(label) {
  return z
    .number({ error: `Enter ${label} as a number.` })
    .int("Use whole numbers.")
    .min(0, "Enter 0 or more.")
    .max(100000, "Use 100000 or fewer.");
}

export const masterySchema = z
  .object({
    topic_id: uuid("Topic not found."),
    attempted_questions: countField("attempted questions"),
    correct_answers: countField("correct answers"),
    incorrect_answers: countField("incorrect answers"),
    self_assessment: z
      .union([z.number().int().min(1).max(5), z.literal(""), z.null()])
      .optional()
      .transform((value) => (value === "" || value == null ? null : value)),
    last_studied_at: nullableDateString("Pick a valid last studied date."),
    last_revised_at: nullableDateString("Pick a valid last revised date."),
    notes: optionalText(2000, "Use 2000 characters or fewer."),
  })
  .superRefine((data, ctx) => {
    if (data.correct_answers + data.incorrect_answers > data.attempted_questions) {
      ctx.addIssue({
        code: "custom",
        path: ["attempted_questions"],
        message: "Attempted questions must be at least correct plus incorrect.",
      });
    }
  });
