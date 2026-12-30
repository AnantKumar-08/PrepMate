import { z } from "zod";
import { nullableUuid, uuid } from "@/lib/validation/common";

const isoDateTime = (message) =>
  z
    .string({ error: message })
    .trim()
    .refine((value) => !Number.isNaN(Date.parse(value)), message);

const minutes = (min, max, message) =>
  z.coerce
    .number({ error: message })
    .int(message)
    .min(min, message)
    .max(max, message);

export const focusSessionCreateSchema = z
  .object({
    goal_id: nullableUuid("Goal not found."),
    subject_id: nullableUuid("Subject not found."),
    topic_id: nullableUuid("Topic not found."),
    started_at: isoDateTime("Start time is not valid."),
    ended_at: isoDateTime("End time is not valid."),
    planned_minutes: minutes(1, 240, "Planned minutes must be between 1 and 240."),
    actual_minutes: minutes(0, 240, "Actual minutes must be between 0 and 240."),
  })
  .refine((data) => Date.parse(data.ended_at) >= Date.parse(data.started_at), {
    message: "End time must be the same as or after the start time.",
    path: ["ended_at"],
  });

export const focusSessionIdSchema = z.object({
  id: uuid("Focus session not found."),
});
