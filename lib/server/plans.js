import "server-only";

import { parseDateOnly } from "@/lib/goals/duration";

/**
 * Server-side write helpers for study-plan proposals.
 *
 * Every query filters by the verified user id. Row Level Security enforces
 * the same rule in the database. Plan tasks are written only by
 * saveApprovedPlan(), which is called after the student approves a proposal.
 */

const INSERT_CHUNK = 200;
const DELETE_CHUNK = 100;

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function insertReturning(supabase, table, rows, select) {
  const out = [];
  for (const part of chunk(rows, INSERT_CHUNK)) {
    const { data, error } = await supabase.from(table).insert(part).select(select);
    if (error) return { data: null, error };
    out.push(...(data ?? []));
  }
  return { data: out, error: null };
}

async function insertOnly(supabase, table, rows) {
  for (const part of chunk(rows, INSERT_CHUNK)) {
    const { error } = await supabase.from(table).insert(part);
    if (error) return error;
  }
  return null;
}

async function deleteInChunks(supabase, table, userId, column, ids, extra = () => {}) {
  for (const part of chunk(ids, DELETE_CHUNK)) {
    let query = supabase.from(table).delete().eq("user_id", userId).in(column, part);
    query = extra(query);
    const { error } = await query;
    if (error) return error;
  }
  return null;
}

/**
 * Write the days and items of a new proposal generation.
 * `days` items must already be validated and linked to real goal topics.
 */
export async function insertPlanDaysAndItems(supabase, userId, generationId, days) {
  const cleanDays = (days ?? []).filter((day) => Array.isArray(day.items) && day.items.length > 0);
  if (cleanDays.length === 0) return { ok: true, dayCount: 0, itemCount: 0 };

  const dayRows = cleanDays.map((day) => ({
    user_id: userId,
    generation_id: generationId,
    plan_date: day.date,
    is_locked: Boolean(day.is_locked),
    note: day.note ?? null,
  }));
  const insertedDays = await insertReturning(
    supabase,
    "study_plan_days",
    dayRows,
    "id, plan_date",
  );
  if (insertedDays.error) {
    console.error("[plans] insert plan days failed:", insertedDays.error.code, insertedDays.error.message);
    return { ok: false, error: insertedDays.error };
  }
  const dayIdByDate = new Map(insertedDays.data.map((row) => [row.plan_date, row.id]));

  const itemRows = [];
  for (const day of cleanDays) {
    const dayId = dayIdByDate.get(day.date);
    if (!dayId) continue;
    (day.items ?? []).forEach((item, index) => {
      itemRows.push({
        user_id: userId,
        plan_day_id: dayId,
        topic_id: item.topic_id ?? null,
        subject_name: item.subject_name ?? null,
        chapter_name: item.chapter_name ?? null,
        task_title: item.task_title,
        task_type: item.task_type,
        estimated_minutes: item.estimated_minutes,
        priority: item.priority,
        position: index,
      });
    });
  }

  if (itemRows.length > 0) {
    const itemError = await insertOnly(supabase, "study_plan_items", itemRows);
    if (itemError) {
      console.error("[plans] insert plan items failed:", itemError.code, itemError.message);
      // The caller deletes the half-written generation.
      return { ok: false, error: itemError };
    }
  }

  return { ok: true, dayCount: cleanDays.length, itemCount: itemRows.length };
}

/** Recalculate and store the total minutes of a proposal after an edit. */
export async function refreshGenerationTotal(supabase, userId, generationId) {
  const { data: days, error: daysError } = await supabase
    .from("study_plan_days")
    .select("id")
    .eq("user_id", userId)
    .eq("generation_id", generationId);
  if (daysError) return null;

  let total = 0;
  for (const part of chunk((days ?? []).map((day) => day.id), 50)) {
    const { data: items, error: itemsError } = await supabase
      .from("study_plan_items")
      .select("estimated_minutes")
      .eq("user_id", userId)
      .in("plan_day_id", part);
    if (itemsError) return null;
    total += (items ?? []).reduce((sum, item) => sum + (Number(item.estimated_minutes) || 0), 0);
  }

  const { error: updateError } = await supabase
    .from("ai_plan_generations")
    .update({ total_estimated_minutes: total })
    .eq("id", generationId)
    .eq("user_id", userId);
  if (updateError) {
    console.error("[plans] total refresh failed:", updateError.code, updateError.message);
    return null;
  }
  return total;
}

/** All plan-generated tasks of one goal, limited to the signed-in user. */
async function listGoalPlanTasks(supabase, userId, goalId) {
  const { data, error } = await supabase
    .from("study_tasks")
    .select("id, is_completed, is_locked, source_plan_item_id")
    .eq("user_id", userId)
    .eq("goal_id", goalId)
    .not("source_plan_item_id", "is", null);
  return { data: data ?? [], error };
}

/**
 * Save an approved proposal as real study tasks.
 *
 * Order of operations:
 * 1. Claim the proposal by changing status from 'proposed' to 'approved'.
 *    A second click or a second tab finds no 'proposed' row and is rejected.
 * 2. Insert one task per item. Each task stores source_plan_item_id, and the
 *    unique index on that column prevents a duplicate task for the same item.
 * 3. If anything fails, remove the tasks made here and put the status back.
 * 4. Optionally remove pending, unlocked tasks from earlier plans (replace),
 *    never completed or locked tasks.
 * 5. Optionally move the goal deadline to the target date used by the plan.
 *
 * `items` rows: { itemId, plan_date, topic_id, subject_id, title, task_type,
 * estimated_minutes, priority }.
 */
export async function saveApprovedPlan(
  supabase,
  userId,
  { generation, goal, items, replaceExisting, updateDeadline, targetDeadline },
) {
  const totalMinutes = items.reduce((sum, item) => sum + item.estimated_minutes, 0);
  const itemIds = items.map((item) => item.itemId);

  const existing = await listGoalPlanTasks(supabase, userId, goal.id);
  if (existing.error) {
    console.error("[plans] approve task load failed:", existing.error.code, existing.error.message);
    return { ok: false, message: "Could not check the existing plan tasks for this goal. Try again." };
  }
  const oldReplaceableIds = existing.data
    .filter((task) => !task.is_completed && !task.is_locked)
    .map((task) => task.id);

  // 1. Claim the proposal (optimistic lock on status).
  const { data: claimed, error: claimError } = await supabase
    .from("ai_plan_generations")
    .update({
      status: "approved",
      approved_at: new Date().toISOString(),
      total_estimated_minutes: totalMinutes,
    })
    .eq("id", generation.id)
    .eq("user_id", userId)
    .eq("status", "proposed")
    .select("id")
    .maybeSingle();
  if (claimError) {
    console.error("[plans] approve claim failed:", claimError.code, claimError.message);
    return { ok: false, message: "Could not approve the plan. Try again." };
  }
  if (!claimed) {
    return {
      ok: false,
      message: "This plan was already approved or is no longer a proposal. Reload the page.",
    };
  }

  // 2. Insert the tasks.
  const taskRows = items.map((item) => ({
    user_id: userId,
    goal_id: goal.id,
    subject_id: item.subject_id ?? null,
    topic_id: item.topic_id ?? null,
    source_plan_item_id: item.itemId,
    title: item.title,
    description: null,
    scheduled_date: item.plan_date,
    estimated_minutes: item.estimated_minutes,
    actual_minutes: null,
    priority: item.priority,
    task_type: item.task_type,
    is_completed: false,
    completed_at: null,
    is_locked: false,
    recurrence_rule: null,
    recurrence_until: null,
    recurrence_parent_id: null,
    notes: null,
  }));

  let insertError = null;
  for (const part of chunk(taskRows, INSERT_CHUNK)) {
    const { error } = await supabase.from("study_tasks").insert(part);
    if (error) {
      insertError = error;
      break;
    }
  }

  if (insertError) {
    console.error("[plans] approve insert failed:", insertError.code, insertError.message);
    // 3. Roll back: remove any tasks written for this proposal and reopen it.
    const cleanupError = await deleteInChunks(
      supabase,
      "study_tasks",
      userId,
      "source_plan_item_id",
      itemIds,
      (query) => query.eq("goal_id", goal.id),
    );
    const { error: reopenError } = await supabase
      .from("ai_plan_generations")
      .update({ status: "proposed", approved_at: null, total_estimated_minutes: generation.total_estimated_minutes ?? null })
      .eq("id", generation.id)
      .eq("user_id", userId)
      .eq("status", "approved");
    if (cleanupError || reopenError) {
      console.error(
        "[plans] approve rollback incomplete:",
        cleanupError?.code || reopenError?.code || "unknown",
      );
      return {
        ok: false,
        message:
          "Could not save the plan tasks and the rollback was incomplete. Reload the page and check the proposal before you try again.",
      };
    }
    return { ok: false, message: "Could not save the plan tasks. Nothing was changed. Try again." };
  }

  const warnings = [];

  // 4. Replace earlier plan tasks (never completed or locked ones).
  let replaced = 0;
  if (replaceExisting && oldReplaceableIds.length > 0) {
    const deleteError = await deleteInChunks(
      supabase,
      "study_tasks",
      userId,
      "id",
      oldReplaceableIds,
      (query) =>
        query
          .eq("goal_id", goal.id)
          .eq("is_completed", false)
          .eq("is_locked", false),
    );
    if (deleteError) {
      console.error("[plans] approve replace failed:", deleteError.code, deleteError.message);
      warnings.push(
        "The new tasks were saved, but some earlier plan tasks could not be removed. Delete them in the planner if needed.",
      );
    } else {
      replaced = oldReplaceableIds.length;
    }
  }

  // 5. Optional deadline move.
  let deadlineUpdated = false;
  if (updateDeadline && parseDateOnly(targetDeadline)) {
    if (goal.start_date && targetDeadline < goal.start_date) {
      warnings.push("The goal deadline was not changed because it is before the goal start date.");
    } else {
      const { data: updatedGoal, error: deadlineError } = await supabase
        .from("academic_goals")
        .update({ deadline: targetDeadline })
        .eq("id", goal.id)
        .eq("user_id", userId)
        .select("id")
        .maybeSingle();
      if (deadlineError || !updatedGoal) {
        console.error("[plans] approve deadline failed:", deadlineError?.code, deadlineError?.message);
        warnings.push("The plan was saved, but the goal deadline could not be updated.");
      } else {
        deadlineUpdated = true;
      }
    }
  }

  return {
    ok: true,
    tasksCreated: taskRows.length,
    replaced,
    deadlineUpdated,
    warnings,
  };
}

/** Delete an owned draft generation (a failed new draft or a replaced draft). */
export async function deleteOwnedGeneration(supabase, userId, generationId) {
  const { error } = await supabase
    .from("ai_plan_generations")
    .delete()
    .eq("id", generationId)
    .eq("user_id", userId)
    .eq("status", "proposed");
  if (error) {
    console.error("[plans] generation delete failed:", error.code, error.message);
    return false;
  }
  return true;
}
