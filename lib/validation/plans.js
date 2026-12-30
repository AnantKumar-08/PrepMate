import { z } from "zod";
import { parseDateOnly } from "@/lib/goals/duration";
import { TASK_TYPES } from "@/lib/planner/constants";
import { HOLIDAY_LIMIT, INTENSITY_VALUES, PREPARATION_LEVEL_VALUES } from "@/lib/plans/feasibility";
import {
  dateString,
  nullableDateString,
  nullableUuid,
  optionalText,
  uuid,
} from "@/lib/validation/common";

const TASK_TYPE_VALUES = TASK_TYPES.map((type) => type.value);
const PRIORITY_VALUES = ["low", "medium", "high"];
const TOPIC_REQUIRED_TYPES = ["learn", "practice", "revise"];

const titleField = z
  .string({ error: "Enter a title." })
  .trim()
  .min(1, "Enter a title.")
  .max(160, "Use 160 characters or fewer.");

const minutesField = z
  .number({ error: "Enter minutes as a number." })
  .int("Use whole minutes.")
  .min(5, "Enter at least 5 minutes.")
  .max(1440, "Use 1440 minutes or fewer.");

const priorityField = z.enum(PRIORITY_VALUES, { error: "Pick a priority." });
const taskTypeField = z.enum(TASK_TYPE_VALUES, { error: "Pick a task type." });

function requireTopicForSession(data, ctx) {
  if (TOPIC_REQUIRED_TYPES.includes(data.task_type) && !data.topic_id) {
    ctx.addIssue({
      code: "custom",
      path: ["topic_id"],
      message: "Pick a topic for a learn, practice or revision session.",
    });
  }
}

// ---------------------------------------------------------------------------
// AI-assisted goal creation (Mode 2)
// ---------------------------------------------------------------------------

export const aiGoalSchema = z
  .object({
    title: z
      .string({ error: "Enter a goal title." })
      .trim()
      .min(2, "Enter a goal title of at least 2 characters.")
      .max(120, "Use 120 characters or fewer."),
    exam_name: optionalText(120, "Use 120 characters or fewer."),
    start_date: dateString("Enter a valid start date."),
    deadline: dateString("Pick a target deadline."),
    priority: z.enum(PRIORITY_VALUES, { error: "Pick a priority." }).optional().default("medium"),
    preparation_level: z
      .enum(["", ...PREPARATION_LEVEL_VALUES])
      .optional()
      .default(""),
    syllabus_id: uuid("Pick an approved syllabus."),
  })
  .superRefine((data, ctx) => {
    const start = parseDateOnly(data.start_date);
    const end = parseDateOnly(data.deadline);
    if (start && end && end < start) {
      ctx.addIssue({
        code: "custom",
        path: ["deadline"],
        message: "The target deadline must be on or after the start date.",
      });
    }
  });

// ---------------------------------------------------------------------------
// Plan generation request (API body)
// ---------------------------------------------------------------------------

export const planGenerateSchema = z
  .object({
    goal_id: uuid("Goal not found."),
    start_date: dateString("Pick a valid start date."),
    target_deadline: nullableDateString("Pick a valid target deadline."),
    daily_study_hours: z
      .number({ error: "Enter hours as a number." })
      .min(0.5, "Enter at least 0.5 hours.")
      .max(16, "Enter 16 hours or fewer."),
    weekly_study_days: z
      .array(z.number().int().min(1).max(7))
      .min(1, "Pick at least one study day.")
      .max(7, "Pick no more than 7 study days."),
    holidays: z
      .array(dateString("Holidays must be valid dates."))
      .max(HOLIDAY_LIMIT, `Add up to ${HOLIDAY_LIMIT} holidays.`)
      .optional()
      .default([]),
    preparation_level: z
      .enum(PREPARATION_LEVEL_VALUES, { error: "Pick a preparation level." })
      .optional()
      .default("beginner"),
    intensity: z
      .enum(INTENSITY_VALUES, { error: "Pick a preparation intensity." })
      .optional()
      .default("balanced"),
    include_revision: z.boolean().optional().default(true),
    include_mock: z.boolean().optional().default(true),
    included_topic_ids: z
      .array(uuid("Topic not found."))
      .min(1, "Include at least one topic.")
      .max(400, "Too many topics in one request."),
    replace_generation_id: nullableUuid("Proposal not found."),
    consent: z
      .boolean({ error: "Tick the consent box before PrepTrack sends anything to the AI provider." })
      .refine(
        (value) => value === true,
        "Tick the consent box before PrepTrack sends anything to the AI provider.",
      ),
  })
  .superRefine((data, ctx) => {
    const start = parseDateOnly(data.start_date);
    const target = parseDateOnly(data.target_deadline ?? "");
    if (start && target && target < start) {
      ctx.addIssue({
        code: "custom",
        path: ["target_deadline"],
        message: "The target deadline must be on or after the start date.",
      });
    }
  });

export const regenerateDaySchema = z.object({
  generation_id: uuid("Plan proposal not found."),
  day_id: uuid("Plan day not found."),
  consent: z
    .boolean({ error: "Tick the consent box before PrepTrack sends anything to the AI provider." })
    .refine(
      (value) => value === true,
      "Tick the consent box before PrepTrack sends anything to the AI provider.",
    ),
});

// ---------------------------------------------------------------------------
// Proposal editing
// ---------------------------------------------------------------------------

const itemFields = {
  topic_id: nullableUuid("Topic not found."),
  title: titleField,
  task_type: taskTypeField,
  estimated_minutes: minutesField,
  priority: priorityField,
};

export const planItemUpdateSchema = z
  .object({
    id: uuid("Plan item not found."),
    day_id: uuid("Plan day not found."),
    ...itemFields,
  })
  .superRefine(requireTopicForSession);

export const planItemCreateSchema = z
  .object({
    generation_id: uuid("Plan proposal not found."),
    day_id: uuid("Plan day not found."),
    ...itemFields,
  })
  .superRefine(requireTopicForSession);

export const planItemIdSchema = z.object({ id: uuid("Plan item not found.") });

export const planDayLockSchema = z.object({
  generation_id: uuid("Plan proposal not found."),
  day_id: uuid("Plan day not found."),
  locked: z.boolean(),
});

export const planExcludeTopicSchema = z.object({
  generation_id: uuid("Plan proposal not found."),
  topic_id: uuid("Topic not found."),
});

export const planGenerationIdSchema = z.object({
  generation_id: uuid("Plan proposal not found."),
});

export const planApproveSchema = z.object({
  generation_id: uuid("Plan proposal not found."),
  replace_existing: z.boolean().optional().default(false),
  update_goal_deadline: z.boolean().optional().default(false),
});

/** Row shape accepted from the database before copying items to study_tasks. */
export const planStoredItemSchema = z.object({
  id: uuid("Plan item not found."),
  plan_day_id: uuid("Plan day not found."),
  topic_id: nullableUuid("Topic not found."),
  task_title: titleField,
  task_type: taskTypeField,
  estimated_minutes: minutesField,
  priority: priorityField,
});
