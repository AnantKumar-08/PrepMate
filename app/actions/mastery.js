"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned } from "@/lib/server/ownership";
import { fieldErrors } from "@/lib/validation/helpers";
import { masterySchema } from "@/lib/validation/mastery";
import { computeMasteryLevel } from "@/lib/mastery/mastery";
import { MASTERY_LABELS } from "@/lib/mastery/constants";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

// A date-only value is stored as UTC midnight so reading slice(0, 10) returns
// the same date in every timezone.
function dateToTimestamp(value) {
  return value ? `${value}T00:00:00.000Z` : null;
}

/** Create or update the mastery record for one owned topic. */
export async function saveMastery(input) {
  const parsed = masterySchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const topicRes = await fetchOwned(supabase, "topics", data.topic_id, userId, "id, goal_id");
  if (topicRes.error) return fail("Could not load the topic. Try again.");
  if (!topicRes.row) return fail("Topic not found.");
  const goalId = topicRes.row.goal_id;

  const computed = computeMasteryLevel(data);
  const row = {
    user_id: userId,
    topic_id: data.topic_id,
    status: computed.level,
    attempted_questions: data.attempted_questions,
    correct_answers: data.correct_answers,
    incorrect_answers: data.incorrect_answers,
    self_assessment: data.self_assessment,
    last_studied_at: dateToTimestamp(data.last_studied_at),
    last_revised_at: dateToTimestamp(data.last_revised_at),
    notes: data.notes || null,
  };

  const { error } = await supabase.from("topic_mastery").upsert(row, { onConflict: "topic_id" });
  if (error) {
    console.error("[mastery] save failed:", error.code, error.message);
    return fail(
      "Could not save topic mastery. Check that the SQL migrations have been run, then try again.",
    );
  }

  revalidatePath("/subjects");
  revalidatePath("/revision");
  if (goalId) revalidatePath(`/goals/${goalId}`);
  return {
    ok: true,
    level: computed.level,
    message: `Topic mastery saved: ${MASTERY_LABELS[computed.level]}.`,
  };
}
