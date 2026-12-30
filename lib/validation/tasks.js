import { z } from "zod";
import { differenceInCalendarDays } from "date-fns";
import { parseDateOnly } from "@/lib/goals/duration";
import {
  MAX_RECURRENCE_DAYS,
  REPEAT_VALUES,
} from "@/lib/planner/recurrence";
import {
  dateString,
  nullableDateString,
  nullableUuid,
  optionalText,
  uuid,
} from "@/lib/validation/common";

const taskFields = {
  title: z
    .string({ error: "Enter a task title." })
    .trim()
    .min(1, "Enter a task title.")
    .max(160, "Use 160 characters or fewer."),
  description: optionalText(2000, "Use 2000 characters or fewer."),
  notes: optionalText(2000, "Use 2000 characters or fewer."),
  goal_id: nullableUuid("Goal not found."),
  subject_id: nullableUuid("Subject not found."),
  topic_id: nullableUuid("Topic not found."),
  scheduled_date: dateString("Pick a valid date."),
  estimated_minutes: z
    .number({ error: "Enter minutes as a number." })
    .int("Use whole minutes.")
    .min(1, "Enter at least 1 minute.")
    .max(1440, "Use 1440 minutes or fewer."),
  actual_minutes: z
    .number({ error: "Enter minutes as a number." })
    .int("Use whole minutes.")
    .min(0, "Enter 0 or more.")
    .max(1440, "Use 1440 minutes or fewer.")
    .nullable()
    .optional()
    .default(null),
  priority: z.enum(["low", "medium", "high"], { error: "Pick a priority." }),
  task_type: z.enum(["learn", "practice", "revise", "mock", "buffer", "other"], {
    error: "Pick a task type.",
  }),
  repeat: z.enum(REPEAT_VALUES, { error: "Pick a repeat option." }).optional().default("none"),
  repeat_until: nullableDateString("Pick a valid last repeat date."),
};

function refineTask(data, ctx) {
  if (data.subject_id && !data.goal_id) {
    ctx.addIssue({ code: "custom", path: ["goal_id"], message: "Pick a goal for this subject." });
  }
  if (data.topic_id && !data.subject_id) {
    ctx.addIssue({
      code: "custom",
      path: ["subject_id"],
      message: "Pick a subject for this topic.",
    });
  }
  if (data.repeat !== "none") {
    const start = parseDateOnly(data.scheduled_date);
    const until = parseDateOnly(data.repeat_until ?? "");
    if (!until) {
      ctx.addIssue({
        code: "custom",
        path: ["repeat_until"],
        message: "Pick a date for the last repeat.",
      });
    } else if (start) {
      if (until < start) {
        ctx.addIssue({
          code: "custom",
          path: ["repeat_until"],
          message: "The last repeat date cannot be before the first date.",
        });
      } else if (differenceInCalendarDays(until, start) > MAX_RECURRENCE_DAYS) {
        ctx.addIssue({
          code: "custom",
          path: ["repeat_until"],
          message: "Keep the repeat period to one year or less.",
        });
      }
    }
  }
}

export const taskCreateSchema = z.object(taskFields).superRefine(refineTask);

export const taskUpdateSchema = z
  .object({
    id: uuid("Task not found."),
    ...taskFields,
  })
  .superRefine(refineTask);

export const taskIdSchema = z.object({ id: uuid("Task not found.") });

export const taskCompletionSchema = z.object({
  id: uuid("Task not found."),
  completed: z.boolean(),
});

export const taskRescheduleSchema = z.object({
  id: uuid("Task not found."),
  scheduled_date: dateString("Pick a valid date."),
});

export const rescheduleMovesSchema = z.object({
  moves: z
    .array(
      z.object({
        id: uuid("Task not found."),
        scheduled_date: dateString("Pick a valid date."),
      }),
    )
    .min(1, "Nothing to reschedule.")
    .max(100, "Too many tasks in one request."),
});
