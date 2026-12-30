import { z } from "zod";
import { optionalText, uuid } from "@/lib/validation/common";

export const SUBJECT_COLORS = [
  { value: "", label: "Default" },
  { value: "#22d3ee", label: "Cyan" },
  { value: "#38bdf8", label: "Sky" },
  { value: "#3b82f6", label: "Blue" },
  { value: "#2dd4bf", label: "Teal" },
  { value: "#34d399", label: "Emerald" },
  { value: "#fbbf24", label: "Amber" },
  { value: "#fb7185", label: "Rose" },
  { value: "#8b99ab", label: "Slate" },
];

export const SUBJECT_COLOR_VALUES = SUBJECT_COLORS.map((color) => color.value).filter(Boolean);

const colorField = z
  .string()
  .trim()
  .refine((value) => value === "" || SUBJECT_COLOR_VALUES.includes(value), "Pick a listed color.")
  .optional()
  .default("");

const nameField = z
  .string({ error: "Enter a name." })
  .trim()
  .min(1, "Enter a name.")
  .max(80, "Use 80 characters or fewer.");

export const subjectCreateSchema = z.object({
  goal_id: uuid("Goal not found."),
  name: nameField,
  color: colorField,
});

export const subjectUpdateSchema = z.object({
  id: uuid("Subject not found."),
  name: nameField,
  color: colorField,
});

export const subjectDeleteSchema = z.object({ id: uuid("Subject not found.") });

const topicFields = {
  name: z
    .string({ error: "Enter a topic name." })
    .trim()
    .min(1, "Enter a topic name.")
    .max(160, "Use 160 characters or fewer."),
  chapter_name: optionalText(120, "Use 120 characters or fewer."),
  description: optionalText(1000, "Use 1000 characters or fewer."),
  difficulty: z
    .number()
    .int("Use a whole number from 1 to 5.")
    .min(1, "Use 1 to 5.")
    .max(5, "Use 1 to 5.")
    .nullable()
    .optional()
    .default(null),
  importance: z
    .number()
    .int("Use a whole number from 1 to 5.")
    .min(1, "Use 1 to 5.")
    .max(5, "Use 1 to 5.")
    .nullable()
    .optional()
    .default(null),
  estimated_hours: z
    .number({ error: "Enter hours as a number." })
    .positive("Enter a number above 0.")
    .max(999.99, "Use 999.99 or fewer.")
    .nullable()
    .optional()
    .default(null),
};

export const topicCreateSchema = z.object({
  goal_id: uuid("Goal not found."),
  subject_id: uuid("Subject not found."),
  ...topicFields,
});

export const topicUpdateSchema = z.object({
  id: uuid("Topic not found."),
  ...topicFields,
});

export const topicDeleteSchema = z.object({ id: uuid("Topic not found.") });
