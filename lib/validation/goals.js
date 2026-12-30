import { z } from "zod";
import {
  DURATION_LIMITS,
  DURATION_TYPES,
  computeDeadline,
  parseDateOnly,
} from "@/lib/goals/duration";
import { dateString, optionalText, uuid } from "@/lib/validation/common";

export const GOAL_PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export const GOAL_STATUSES = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "archived", label: "Archived" },
];

export const GOAL_STATUS_LABELS = Object.fromEntries(
  GOAL_STATUSES.map((status) => [status.value, status.label]),
);

export const GOAL_PRIORITY_LABELS = Object.fromEntries(
  GOAL_PRIORITIES.map((priority) => [priority.value, priority.label]),
);

const DURATION_TYPE_VALUES = DURATION_TYPES.map((type) => type.value);

const goalFields = {
  title: z
    .string({ error: "Enter a goal title." })
    .trim()
    .min(2, "Enter a goal title of at least 2 characters.")
    .max(120, "Use 120 characters or fewer."),
  description: optionalText(2000, "Use 2000 characters or fewer."),
  exam_name: optionalText(120, "Use 120 characters or fewer."),
  start_date: dateString("Enter a valid start date."),
  duration_type: z.enum(DURATION_TYPE_VALUES, { error: "Pick a duration type." }),
  duration_amount: z
    .number({ error: "Enter a duration." })
    .int("Use a whole number.")
    .min(1, "Enter at least 1.")
    .nullable()
    .optional()
    .default(null),
  deadline: z.union([z.string().trim(), z.null()]).optional().default(null),
  priority: z.enum(["low", "medium", "high"], { error: "Pick a priority." }),
  preparation_level: z
    .enum(["", "beginner", "intermediate", "advanced"])
    .optional()
    .default(""),
  target_completion_percentage: z
    .number({ error: "Enter a target from 1 to 100." })
    .int("Use a whole number.")
    .min(1, "Enter 1 to 100.")
    .max(100, "Enter 1 to 100."),
  daily_study_hours: z
    .number({ error: "Enter hours as a number." })
    .min(0.5, "Enter at least 0.5 hours.")
    .max(16, "Enter 16 hours or fewer.")
    .nullable()
    .optional()
    .default(null),
  weekly_study_days: z
    .array(z.number().int().min(1).max(7))
    .min(1, "Pick at least one study day.")
    .max(7),
  subjects: z
    .array(
      z
        .string()
        .trim()
        .min(1)
        .max(60, "Use 60 characters or fewer per subject."),
    )
    .max(30, "Add up to 30 subjects.")
    .optional()
    .default([]),
};

function refineGoal(data, ctx) {
  const start = parseDateOnly(data.start_date);
  if (!start) return;

  if (data.duration_type === "custom") {
    const end = parseDateOnly(data.deadline ?? "");
    if (!end) {
      ctx.addIssue({ code: "custom", path: ["deadline"], message: "Pick an end date." });
    } else if (end < start) {
      ctx.addIssue({
        code: "custom",
        path: ["deadline"],
        message: "The end date must be on or after the start date.",
      });
    }
    return;
  }

  if (data.duration_type === "none") return;

  const limit = DURATION_LIMITS[data.duration_type];
  if (data.duration_amount == null) {
    ctx.addIssue({ code: "custom", path: ["duration_amount"], message: "Enter a duration." });
    return;
  }
  if (limit && data.duration_amount > limit) {
    ctx.addIssue({
      code: "custom",
      path: ["duration_amount"],
      message: `Use ${limit} or fewer ${data.duration_type}.`,
    });
  }
}

export const goalSchema = z.object(goalFields).superRefine(refineGoal);

export const goalUpdateSchema = z
  .object({
    id: uuid("Goal not found."),
    ...goalFields,
  })
  .superRefine(refineGoal);

export const goalIdSchema = z.object({ id: uuid("Goal not found.") });

export const goalStatusSchema = z.object({
  id: uuid("Goal not found."),
  action: z.enum(["pause", "resume", "archive", "restore"]),
});

/** The deadline to store for a validated goal form. */
export function resolveGoalDeadline(data) {
  return computeDeadline({
    startDate: data.start_date,
    durationType: data.duration_type,
    durationAmount: data.duration_amount,
    deadline: data.deadline,
  });
}
