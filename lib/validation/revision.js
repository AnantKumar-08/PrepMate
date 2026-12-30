import { z } from "zod";
import { dateString, optionalText, uuid } from "@/lib/validation/common";

export const revisionAddSchema = z.object({
  topic_id: uuid("Topic not found."),
  start_date: dateString("Pick a valid first revision date."),
  schedule_all: z.boolean().optional().default(false),
  notes: optionalText(2000, "Use 2000 characters or fewer."),
});

export const revisionCompleteSchema = z
  .object({
    id: uuid("Revision not found."),
    schedule_next: z.boolean().optional().default(true),
    next_interval_days: z
      .union([
        z.number().int("Use whole days.").min(1, "Use at least 1 day.").max(365, "Use 365 days or fewer."),
        z.literal(""),
        z.null(),
      ])
      .optional()
      .transform((value) => (value === "" || value == null ? null : value)),
    notes: optionalText(2000, "Use 2000 characters or fewer."),
  })
  .superRefine((data, ctx) => {
    if (data.schedule_next && !data.next_interval_days) {
      ctx.addIssue({
        code: "custom",
        path: ["next_interval_days"],
        message: "Pick the next revision interval.",
      });
    }
  });

export const revisionRescheduleSchema = z.object({
  id: uuid("Revision not found."),
  scheduled_date: dateString("Pick a valid revision date."),
});

export const revisionIdSchema = z.object({
  id: uuid("Revision not found."),
});

export const revisionIntervalsSchema = z
  .object({
    intervals: z
      .array(
        z
          .number({ error: "Enter each interval as a whole number of days." })
          .int("Use whole days.")
          .min(1, "Use at least 1 day.")
          .max(365, "Use 365 days or fewer."),
      )
      .min(1, "Keep at least one interval.")
      .max(8, "Keep 8 intervals or fewer."),
  })
  .superRefine((data, ctx) => {
    if (new Set(data.intervals).size !== data.intervals.length) {
      ctx.addIssue({
        code: "custom",
        path: ["intervals"],
        message: "Each interval must be different.",
      });
    }
  });
