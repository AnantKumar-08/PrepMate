import { z } from "zod";
import { dateString, nullableUuid, optionalText, uuid } from "@/lib/validation/common";
import { MAX_SUBJECT_SCORES, TEST_CATEGORY_VALUES } from "@/lib/tests/constants";

function nonNegativeInt(label, max = 100000) {
  return z
    .number({ error: `Enter ${label} as a number.` })
    .int("Use whole numbers.")
    .min(0, "Enter 0 or more.")
    .max(max, `Use ${max} or fewer.`);
}

function optionalInt(label, { min = 0, max = 100000 } = {}) {
  return z
    .union([z.number().int(`Use whole numbers for ${label}.`).min(min, `Enter ${min} or more.`).max(max, `Use ${max} or fewer.`), z.literal(""), z.null()])
    .optional()
    .transform((value) => (value === "" || value == null ? null : value));
}

function optionalDecimal(label, { min = 0, max = 100 } = {}) {
  return z
    .union([
      z.number({ error: `Enter ${label} as a number.` }).min(min, `Enter ${min} or more.`).max(max, `Use ${max} or fewer.`),
      z.literal(""),
      z.null(),
    ])
    .optional()
    .transform((value) => (value === "" || value == null ? null : value));
}

const marks = z
  .number({ error: "Enter marks as a number." })
  .min(0, "Enter 0 or more.")
  .max(100000, "Use 100000 or fewer.");

const positiveMarks = z
  .number({ error: "Enter total marks as a number." })
  .gt(0, "Total marks must be more than 0.")
  .max(100000, "Use 100000 or fewer.");

export const subjectScoreSchema = z
  .object({
    subject_id: nullableUuid("Subject not found."),
    subject_name: optionalText(80, "Use 80 characters or fewer."),
    total_marks: positiveMarks,
    obtained_marks: marks,
    correct_answers: nonNegativeInt("correct answers"),
    incorrect_answers: nonNegativeInt("incorrect answers"),
    unattempted: nonNegativeInt("unattempted questions"),
  })
  .superRefine((row, ctx) => {
    if (!row.subject_id && !row.subject_name.trim()) {
      ctx.addIssue({ code: "custom", path: ["subject_name"], message: "Pick a subject or enter a name." });
    }
    if (row.obtained_marks > row.total_marks) {
      ctx.addIssue({
        code: "custom",
        path: ["obtained_marks"],
        message: "Obtained marks cannot be more than total marks.",
      });
    }
  });

const testFields = {
  name: z
    .string({ error: "Enter a test name." })
    .trim()
    .min(1, "Enter a test name.")
    .max(120, "Use 120 characters or fewer."),
  category: z.enum(TEST_CATEGORY_VALUES, { error: "Pick a test category." }),
  goal_id: nullableUuid("Goal not found."),
  subject_id: nullableUuid("Subject not found."),
  test_date: dateString("Pick a valid test date."),
  total_marks: positiveMarks,
  obtained_marks: marks,
  correct_answers: nonNegativeInt("correct answers"),
  incorrect_answers: nonNegativeInt("incorrect answers"),
  unattempted: nonNegativeInt("unattempted questions"),
  time_taken_minutes: optionalInt("time taken", { min: 0, max: 1440 }),
  rank: optionalInt("rank", { min: 1, max: 1000000 }),
  percentile: optionalDecimal("percentile", { min: 0, max: 100 }),
  source: optionalText(200, "Use 200 characters or fewer."),
  remarks: optionalText(2000, "Use 2000 characters or fewer."),
  subject_scores: z
    .array(subjectScoreSchema)
    .max(MAX_SUBJECT_SCORES, `Add up to ${MAX_SUBJECT_SCORES} subject rows.`)
    .optional()
    .default([]),
};

function refineTest(data, ctx) {
  if (data.obtained_marks > data.total_marks) {
    ctx.addIssue({
      code: "custom",
      path: ["obtained_marks"],
      message: "Obtained marks cannot be more than total marks.",
    });
  }
  const seen = new Set();
  data.subject_scores.forEach((row, index) => {
    const key = (row.subject_id || row.subject_name.trim()).toLowerCase();
    if (seen.has(key)) {
      ctx.addIssue({
        code: "custom",
        path: ["subject_scores", index, "subject_name"],
        message: "Each subject can appear only once.",
      });
    }
    seen.add(key);
  });
}

export const testCreateSchema = z.object(testFields).superRefine(refineTest);

export const testUpdateSchema = z
  .object({ id: uuid("Test not found."), ...testFields })
  .superRefine(refineTest);

export const testIdSchema = z.object({ id: uuid("Test not found.") });
