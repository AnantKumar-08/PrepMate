import { z } from "zod";
import { nullableUuid, optionalText, uuid } from "@/lib/validation/common";
import { MISTAKE_CATEGORY_VALUES } from "@/lib/mistakes/constants";

const mistakeFields = {
  question: z
    .string({ error: "Enter the question or mistake." })
    .trim()
    .min(1, "Enter the question or mistake.")
    .max(2000, "Use 2000 characters or fewer."),
  mistake_category: z.enum(MISTAKE_CATEGORY_VALUES, { error: "Pick a mistake category." }),
  correct_explanation: optionalText(4000, "Use 4000 characters or fewer."),
  source: optionalText(200, "Use 200 characters or fewer."),
  goal_id: nullableUuid("Goal not found."),
  subject_id: nullableUuid("Subject not found."),
  topic_id: nullableUuid("Topic not found."),
};

export const mistakeCreateSchema = z.object(mistakeFields);

export const mistakeUpdateSchema = z.object({
  id: uuid("Mistake not found."),
  ...mistakeFields,
});

export const mistakeResolveSchema = z.object({
  id: uuid("Mistake not found."),
  resolved: z.boolean(),
});

export const mistakeIdSchema = z.object({
  id: uuid("Mistake not found."),
});
