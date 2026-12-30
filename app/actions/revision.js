"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned } from "@/lib/server/ownership";
import { fieldErrors } from "@/lib/validation/helpers";
import {
  revisionAddSchema,
  revisionCompleteSchema,
  revisionIdSchema,
  revisionIntervalsSchema,
  revisionRescheduleSchema,
} from "@/lib/validation/revision";
import {
  DEFAULT_REVISION_INTERVALS,
  MAX_REVISION_INTERVALS,
  normalizeIntervals,
} from "@/lib/revision/constants";
import { addIntervalDays } from "@/lib/revision/schedule";
import { formatDisplayDate, todayString } from "@/lib/goals/duration";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

function revalidateRevisionPaths() {
  revalidatePath("/revision");
  revalidatePath("/subjects");
}

/** Add one revision date, or the full spaced schedule from the saved intervals. */
export async function addRevision(input) {
  const parsed = revisionAddSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const topicRes = await fetchOwned(supabase, "topics", data.topic_id, userId, "id");
  if (topicRes.error) return fail("Could not load the topic. Try again.");
  if (!topicRes.row) return fail("Topic not found.");

  let scheduled = [];
  if (data.schedule_all) {
    const profileRes = await supabase
      .from("profiles")
      .select("revision_intervals")
      .eq("id", userId)
      .maybeSingle();
    if (profileRes.error) {
      console.error("[revision] intervals load failed:", profileRes.error.code, profileRes.error.message);
      return fail("Could not load your revision intervals. Try again.");
    }
    const intervals = normalizeIntervals(profileRes.data?.revision_intervals ?? DEFAULT_REVISION_INTERVALS);
    scheduled = intervals
      .slice(0, MAX_REVISION_INTERVALS)
      .map((days) => ({ scheduled_date: addIntervalDays(data.start_date, days), interval_days: days }))
      .filter((item) => item.scheduled_date);
  } else {
    scheduled = [{ scheduled_date: data.start_date, interval_days: null }];
  }

  if (scheduled.length === 0) {
    return fail("Could not build the revision dates. Check your revision intervals.");
  }

  const existingRes = await supabase
    .from("revisions")
    .select("scheduled_date")
    .eq("user_id", userId)
    .eq("topic_id", data.topic_id);
  if (existingRes.error) {
    console.error("[revision] add load failed:", existingRes.error.code, existingRes.error.message);
    return fail("Could not check the existing revisions. Try again.");
  }
  const existingDates = new Set((existingRes.data ?? []).map((row) => row.scheduled_date));
  const rows = scheduled
    .filter((item) => !existingDates.has(item.scheduled_date))
    .map((item) => ({
      user_id: userId,
      topic_id: data.topic_id,
      scheduled_date: item.scheduled_date,
      interval_days: item.interval_days,
      notes: data.notes || null,
    }));

  if (rows.length === 0) {
    return fail("A revision for this topic already exists on those dates.");
  }

  const { error } = await supabase.from("revisions").insert(rows);
  if (error) {
    console.error("[revision] add failed:", error.code, error.message);
    if (error.code === "23505") {
      return fail("A revision for this topic already exists on one of those dates. Try again.");
    }
    return fail("Could not schedule the revision. Check that the SQL migrations have been run, then try again.");
  }

  revalidateRevisionPaths();
  return {
    ok: true,
    count: rows.length,
    message:
      rows.length === 1
        ? "Revision scheduled."
        : `${rows.length} revisions scheduled from your intervals.`,
  };
}

/**
 * Mark a revision as revised. Optionally schedule the next revision on a later
 * date, and update the topic's last revised date.
 */
export async function completeRevision(input) {
  const parsed = revisionCompleteSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const existingRes = await fetchOwned(
    supabase,
    "revisions",
    data.id,
    userId,
    "id, topic_id, scheduled_date, completed_at",
  );
  if (existingRes.error) return fail("Could not load the revision. Try again.");
  const existing = existingRes.row;
  if (!existing) return fail("Revision not found.");
  if (existing.completed_at) return fail("This revision is already marked as revised.");

  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from("revisions")
    .update({ completed_at: nowIso, notes: data.notes || null })
    .eq("id", data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[revision] complete failed:", error.code, error.message);
    return fail("Could not mark the revision as revised. Try again.");
  }

  // Keep the topic's last revised date current when a mastery row exists.
  const masteryRes = await supabase
    .from("topic_mastery")
    .update({ last_revised_at: nowIso })
    .eq("topic_id", existing.topic_id)
    .eq("user_id", userId);
  if (masteryRes.error) {
    console.error("[revision] mastery date failed:", masteryRes.error.code, masteryRes.error.message);
  }

  let nextDate = null;
  let warning = "";
  if (data.schedule_next) {
    nextDate = addIntervalDays(todayString(), data.next_interval_days);
    if (nextDate) {
      const { error: nextError } = await supabase.from("revisions").insert({
        user_id: userId,
        topic_id: existing.topic_id,
        scheduled_date: nextDate,
        interval_days: data.next_interval_days,
      });
      if (nextError && nextError.code !== "23505") {
        console.error("[revision] next failed:", nextError.code, nextError.message);
        warning = " The next revision date could not be scheduled. Add it again.";
        nextDate = null;
      }
    }
  }

  revalidateRevisionPaths();
  return {
    ok: true,
    nextDate,
    message: nextDate
      ? `Revision marked revised. Next revision on ${formatDisplayDate(nextDate, "d MMM yyyy")}.`
      : `Revision marked revised.${warning}`,
  };
}

/** Move a pending revision to another date. */
export async function rescheduleRevision(input) {
  const parsed = revisionRescheduleSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { id, scheduled_date } = parsed.data;

  const existingRes = await fetchOwned(supabase, "revisions", id, userId, "id, completed_at, scheduled_date");
  if (existingRes.error) return fail("Could not load the revision. Try again.");
  const existing = existingRes.row;
  if (!existing) return fail("Revision not found.");
  if (existing.completed_at) return fail("Completed revisions cannot be moved.");
  if (existing.scheduled_date === scheduled_date) {
    return { ok: true, message: "The revision is already on that date." };
  }

  const { error } = await supabase
    .from("revisions")
    .update({ scheduled_date })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) {
    console.error("[revision] reschedule failed:", error.code, error.message);
    if (error.code === "23505") {
      return fail("A revision for this topic already exists on that date.");
    }
    return fail("Could not move the revision. Try again.");
  }

  revalidateRevisionPaths();
  return { ok: true, message: "Revision date updated." };
}

/** Delete one revision row. */
export async function deleteRevision(input) {
  const parsed = revisionIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const existingRes = await fetchOwned(supabase, "revisions", parsed.data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the revision. Try again.");
  if (!existingRes.row) return fail("Revision not found.");

  const { error } = await supabase
    .from("revisions")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[revision] delete failed:", error.code, error.message);
    return fail("Could not delete the revision. Try again.");
  }

  revalidateRevisionPaths();
  return { ok: true, message: "Revision deleted." };
}

/** Save the student's own spaced revision intervals (in days). */
export async function saveRevisionIntervals(input) {
  const parsed = revisionIntervalsSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const intervals = normalizeIntervals(parsed.data.intervals);
  if (intervals.length === 0) {
    return fail("Keep at least one interval between 1 and 365 days.");
  }

  const { error } = await supabase
    .from("profiles")
    .upsert({ id: userId, revision_intervals: intervals }, { onConflict: "id" });
  if (error) {
    console.error("[revision] intervals save failed:", error.code, error.message);
    return fail("Could not save your revision intervals. Check that the SQL migrations have been run, then try again.");
  }

  revalidatePath("/revision");
  return { ok: true, intervals, message: "Revision intervals saved." };
}
