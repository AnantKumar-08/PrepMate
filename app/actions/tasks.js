"use server";

import { revalidatePath } from "next/cache";
import { addDays } from "date-fns";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned, resolveTaskRefs } from "@/lib/server/ownership";
import { fieldErrors } from "@/lib/validation/helpers";
import {
  rescheduleMovesSchema,
  taskCompletionSchema,
  taskCreateSchema,
  taskIdSchema,
  taskRescheduleSchema,
  taskUpdateSchema,
} from "@/lib/validation/tasks";
import {
  MAX_RECURRENCE_OCCURRENCES,
  buildRecurrenceRule,
  expandRecurrenceDates,
  repeatChoiceFromRule,
} from "@/lib/planner/recurrence";
import { buildRescheduleSuggestion, DEFAULT_DAILY_MINUTES } from "@/lib/planner/reschedule";
import { parseDateOnly, toDateString, todayString } from "@/lib/goals/duration";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

function revalidateTaskPaths(goalIds = []) {
  const paths = new Set(["/planner", "/dashboard", "/goals", "/subjects"]);
  for (const id of goalIds) {
    if (id) paths.add(`/goals/${id}`);
  }
  for (const path of paths) revalidatePath(path);
}

function taskRow(data, refs, userId, extra = {}) {
  return {
    user_id: userId,
    goal_id: refs.goal_id,
    subject_id: refs.subject_id,
    topic_id: refs.topic_id,
    title: data.title,
    description: data.description || null,
    notes: data.notes || null,
    scheduled_date: data.scheduled_date,
    estimated_minutes: data.estimated_minutes,
    actual_minutes: data.actual_minutes ?? null,
    priority: data.priority,
    task_type: data.task_type,
    is_completed: false,
    completed_at: null,
    is_locked: false,
    source_plan_item_id: null,
    recurrence_rule: null,
    recurrence_until: null,
    recurrence_parent_id: null,
    ...extra,
  };
}

/**
 * Work out the repeat dates for a task form. The first matching date becomes
 * the parent task; later dates become child occurrences.
 */
function planRecurrence({ scheduled_date, repeat, repeat_until }, keepRule = null) {
  if (repeat === "none") {
    return { rule: null, until: null, dates: [scheduled_date] };
  }
  const start = parseDateOnly(scheduled_date);
  if (!start) {
    return { error: "Pick a valid date.", field: "scheduled_date" };
  }
  const until = repeat_until || toDateString(addDays(start, 30));
  const rule = keepRule || buildRecurrenceRule(repeat, scheduled_date);
  if (!rule) {
    return { error: "Pick a valid repeat option.", field: "repeat" };
  }
  const dates = expandRecurrenceDates({ startDate: scheduled_date, rule, untilDate: until });
  if (dates.length === 0) {
    return { error: "These repeat settings do not create any tasks.", field: "repeat_until" };
  }
  if (dates.length > MAX_RECURRENCE_OCCURRENCES) {
    return {
      error: `That repeat creates more than ${MAX_RECURRENCE_OCCURRENCES} tasks. Choose a shorter repeat period.`,
      field: "repeat_until",
    };
  }
  return { rule, until, dates };
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export async function createTask(input) {
  const parsed = taskCreateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const resolved = await resolveTaskRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  const plan = planRecurrence(data);
  if (plan.error) return fail(plan.error, { [plan.field]: plan.error });

  if (data.repeat === "none") {
    const { data: row, error } = await supabase
      .from("study_tasks")
      .insert(taskRow(data, resolved.refs, userId))
      .select("id")
      .single();
    if (error) {
      console.error("[tasks] create failed:", error.code, error.message);
      return fail(
        "Could not save the task. Check that the SQL migrations have been run, then try again.",
      );
    }
    revalidateTaskPaths([resolved.refs.goal_id]);
    return { ok: true, taskId: row.id, message: "Task created." };
  }

  const firstDate = plan.dates[0];
  const parentRow = taskRow({ ...data, scheduled_date: firstDate }, resolved.refs, userId, {
    recurrence_rule: plan.rule,
    recurrence_until: plan.until,
  });
  const { data: parent, error } = await supabase
    .from("study_tasks")
    .insert(parentRow)
    .select("id")
    .single();
  if (error) {
    console.error("[tasks] create repeating failed:", error.code, error.message);
    return fail(
      "Could not save the repeating task. Check that SQL migration 0005 has been run, then try again.",
    );
  }

  const children = plan.dates
    .slice(1)
    .map((date) =>
      taskRow({ ...data, scheduled_date: date }, resolved.refs, userId, {
        recurrence_parent_id: parent.id,
      }),
    );

  if (children.length > 0) {
    const { error: childError } = await supabase.from("study_tasks").insert(children);
    if (childError) {
      console.error("[tasks] create repeat occurrences failed:", childError.code, childError.message);
      await supabase.from("study_tasks").delete().eq("id", parent.id).eq("user_id", userId);
      return fail("Could not create the repeating tasks. Try again.");
    }
  }

  revalidateTaskPaths([resolved.refs.goal_id]);
  return {
    ok: true,
    taskId: parent.id,
    message: `Task created with ${plan.dates.length} occurrences.`,
  };
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

export async function updateTask(input) {
  const parsed = taskUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const existingRes = await fetchOwned(
    supabase,
    "study_tasks",
    data.id,
    userId,
    "id, goal_id, scheduled_date, is_completed, recurrence_rule, recurrence_until, recurrence_parent_id",
  );
  if (existingRes.error) return fail("Could not load the task. Try again.");
  const existing = existingRes.row;
  if (!existing) return fail("Task not found.");

  const resolved = await resolveTaskRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  if (existing.is_completed && data.scheduled_date !== existing.scheduled_date) {
    return fail("Reopen this task before you move it to another date.", {
      scheduled_date: "Reopen the task before moving it.",
    });
  }

  const base = {
    goal_id: resolved.refs.goal_id,
    subject_id: resolved.refs.subject_id,
    topic_id: resolved.refs.topic_id,
    title: data.title,
    description: data.description || null,
    notes: data.notes || null,
    scheduled_date: data.scheduled_date,
    estimated_minutes: data.estimated_minutes,
    actual_minutes: data.actual_minutes ?? null,
    priority: data.priority,
    task_type: data.task_type,
  };

  // A child occurrence is edited on its own. Repeat settings live on the parent.
  if (existing.recurrence_parent_id) {
    const { error } = await supabase
      .from("study_tasks")
      .update(base)
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) {
      console.error("[tasks] update occurrence failed:", error.code, error.message);
      return fail("Could not update the task. Try again.");
    }
    revalidateTaskPaths([existing.goal_id, resolved.refs.goal_id]);
    return { ok: true, message: "Task updated." };
  }

  const wasRecurring = Boolean(existing.recurrence_rule);
  const wantsRecurring = data.repeat !== "none";

  if (!wasRecurring && !wantsRecurring) {
    const { error } = await supabase
      .from("study_tasks")
      .update({ ...base, recurrence_rule: null, recurrence_until: null })
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) {
      console.error("[tasks] update failed:", error.code, error.message);
      return fail("Could not update the task. Try again.");
    }
    revalidateTaskPaths([existing.goal_id, resolved.refs.goal_id]);
    return { ok: true, message: "Task updated." };
  }

  if (!wantsRecurring) {
    // Stop repeating: completed occurrences stay as history, pending ones go.
    const { error: deleteError } = await supabase
      .from("study_tasks")
      .delete()
      .eq("recurrence_parent_id", data.id)
      .eq("user_id", userId)
      .eq("is_completed", false);
    if (deleteError) {
      console.error("[tasks] stop repeat failed:", deleteError.code, deleteError.message);
      return fail("Could not update the repeating task. Try again.");
    }
    const { error } = await supabase
      .from("study_tasks")
      .update({ ...base, recurrence_rule: null, recurrence_until: null })
      .eq("id", data.id)
      .eq("user_id", userId);
    if (error) {
      console.error("[tasks] update failed:", error.code, error.message);
      return fail("Could not update the task. Try again.");
    }
    revalidateTaskPaths([existing.goal_id, resolved.refs.goal_id]);
    return { ok: true, message: "Task updated. Pending repeat occurrences were removed." };
  }

  // Keep a stored rule (for example a multi-day weekly rule) when the repeat
  // choice and first date did not change, so editing other fields never
  // rewrites the series pattern.
  const keepRule =
    existing.recurrence_rule &&
    repeatChoiceFromRule(existing.recurrence_rule) === data.repeat &&
    existing.scheduled_date === data.scheduled_date
      ? existing.recurrence_rule
      : null;
  const plan = planRecurrence(data, keepRule);
  if (plan.error) return fail(plan.error, { [plan.field]: plan.error });

  const firstDate = plan.dates[0];
  const unchanged =
    existing.recurrence_rule === plan.rule &&
    existing.recurrence_until === plan.until &&
    existing.scheduled_date === firstDate;

  if (!unchanged) {
    const { error: deleteError } = await supabase
      .from("study_tasks")
      .delete()
      .eq("recurrence_parent_id", data.id)
      .eq("user_id", userId)
      .eq("is_completed", false);
    if (deleteError) {
      console.error("[tasks] clear repeat failed:", deleteError.code, deleteError.message);
      return fail("Could not update the repeating tasks. Try again.");
    }
  }

  const { error } = await supabase
    .from("study_tasks")
    .update({
      ...base,
      scheduled_date: firstDate,
      recurrence_rule: plan.rule,
      recurrence_until: plan.until,
    })
    .eq("id", data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[tasks] update repeating failed:", error.code, error.message);
    return fail(
      "Could not update the task. Check that SQL migration 0005 has been run, then try again.",
    );
  }

  if (!unchanged) {
    const today = todayString();
    const children = plan.dates
      .slice(1)
      .filter((date) => date >= today)
      .map((date) =>
        taskRow({ ...data, scheduled_date: date }, resolved.refs, userId, {
          recurrence_parent_id: data.id,
        }),
      );
    if (children.length > 0) {
      const { error: childError } = await supabase.from("study_tasks").insert(children);
      if (childError) {
        console.error("[tasks] recreate repeat failed:", childError.code, childError.message);
        revalidateTaskPaths([existing.goal_id, resolved.refs.goal_id]);
        return {
          ok: false,
          message: "The task was saved, but its new repeat dates could not be created. Edit it again to retry.",
        };
      }
    }
  }

  revalidateTaskPaths([existing.goal_id, resolved.refs.goal_id]);
  return { ok: true, message: "Task updated." };
}

// ---------------------------------------------------------------------------
// Complete / incomplete
// ---------------------------------------------------------------------------

export async function setTaskCompletion(input) {
  const parsed = taskCompletionSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { id, completed } = parsed.data;
  const existing = await fetchOwned(supabase, "study_tasks", id, userId, "id, goal_id");
  if (existing.error) return fail("Could not load the task. Try again.");
  if (!existing.row) return fail("Task not found.");

  const { error } = await supabase
    .from("study_tasks")
    .update({
      is_completed: completed,
      completed_at: completed ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) {
    console.error("[tasks] completion failed:", error.code, error.message);
    return fail("Could not update the task. Try again.");
  }

  revalidateTaskPaths([existing.row.goal_id]);
  return {
    ok: true,
    completed,
    message: completed ? "Task marked complete." : "Task marked pending.",
  };
}

// ---------------------------------------------------------------------------
// Duplicate
// ---------------------------------------------------------------------------

export async function duplicateTask(input) {
  const parsed = taskIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const existingRes = await fetchOwned(supabase, "study_tasks", parsed.data.id, userId, "*");
  if (existingRes.error) return fail("Could not load the task. Try again.");
  const existing = existingRes.row;
  if (!existing) return fail("Task not found.");

  const copy = {
    user_id: userId,
    goal_id: existing.goal_id,
    subject_id: existing.subject_id,
    topic_id: existing.topic_id,
    title: existing.title,
    description: existing.description,
    notes: existing.notes,
    scheduled_date: existing.scheduled_date,
    estimated_minutes: existing.estimated_minutes,
    actual_minutes: null,
    priority: existing.priority,
    task_type: existing.task_type,
    is_completed: false,
    completed_at: null,
    is_locked: false,
    source_plan_item_id: null,
    recurrence_rule: null,
    recurrence_until: null,
    recurrence_parent_id: null,
  };

  const { data: row, error } = await supabase
    .from("study_tasks")
    .insert(copy)
    .select("id")
    .single();
  if (error) {
    console.error("[tasks] duplicate failed:", error.code, error.message);
    return fail("Could not duplicate the task. Try again.");
  }

  revalidateTaskPaths([existing.goal_id]);
  return { ok: true, taskId: row.id, message: "Task duplicated." };
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export async function deleteTask(input) {
  const parsed = taskIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { id } = parsed.data;
  const existingRes = await fetchOwned(
    supabase,
    "study_tasks",
    id,
    userId,
    "id, goal_id, recurrence_rule, recurrence_parent_id",
  );
  if (existingRes.error) return fail("Could not load the task. Try again.");
  const existing = existingRes.row;
  if (!existing) return fail("Task not found.");

  const isSeriesParent = !existing.recurrence_parent_id && Boolean(existing.recurrence_rule);

  if (isSeriesParent) {
    // Remove pending future occurrences. Completed ones stay in history.
    const { error: childError } = await supabase
      .from("study_tasks")
      .delete()
      .eq("recurrence_parent_id", id)
      .eq("user_id", userId)
      .eq("is_completed", false);
    if (childError) {
      console.error("[tasks] delete occurrences failed:", childError.code, childError.message);
      return fail("Could not delete the repeating task. Try again.");
    }
  }

  const { data: deleted, error } = await supabase
    .from("study_tasks")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");
  if (error) {
    console.error("[tasks] delete failed:", error.code, error.message);
    return fail("Could not delete the task. Try again.");
  }
  if (!deleted || deleted.length === 0) return fail("Task not found.");

  revalidateTaskPaths([existing.goal_id]);
  return {
    ok: true,
    message: isSeriesParent
      ? "Repeating task and its pending occurrences deleted."
      : "Task deleted.",
  };
}

// ---------------------------------------------------------------------------
// Reschedule a single task (edit modal, quick moves, drag and drop)
// ---------------------------------------------------------------------------

export async function rescheduleTask(input) {
  const parsed = taskRescheduleSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { id, scheduled_date } = parsed.data;
  const existingRes = await fetchOwned(
    supabase,
    "study_tasks",
    id,
    userId,
    "id, goal_id, is_completed, scheduled_date",
  );
  if (existingRes.error) return fail("Could not load the task. Try again.");
  const existing = existingRes.row;
  if (!existing) return fail("Task not found.");
  if (existing.is_completed) {
    return fail("Completed tasks cannot be moved. Reopen the task first.");
  }
  if (existing.scheduled_date === scheduled_date) return { ok: true, message: "Task is already on that day." };

  const { error } = await supabase
    .from("study_tasks")
    .update({ scheduled_date })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) {
    console.error("[tasks] reschedule failed:", error.code, error.message);
    return fail("Could not move the task. Try again.");
  }

  revalidateTaskPaths([existing.goal_id]);
  return { ok: true, message: "Task rescheduled." };
}

// ---------------------------------------------------------------------------
// Missed tasks: suggestion + apply
// ---------------------------------------------------------------------------

/**
 * Suggest new dates for missed tasks. Reads only the signed-in user's tasks
 * and profile. Nothing is saved here.
 */
export async function suggestMissedReschedule() {
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const today = todayString();
  const horizonEnd = toDateString(addDays(parseDateOnly(today), 60));

  const [missedRes, upcomingRes, profileRes] = await Promise.all([
    supabase
      .from("study_tasks")
      .select("id, title, scheduled_date, estimated_minutes, priority, is_completed")
      .eq("user_id", userId)
      .eq("is_completed", false)
      .lt("scheduled_date", today)
      .order("scheduled_date", { ascending: true })
      .limit(100),
    supabase
      .from("study_tasks")
      .select("id, scheduled_date, estimated_minutes, is_completed")
      .eq("user_id", userId)
      .eq("is_completed", false)
      .gte("scheduled_date", today)
      .lte("scheduled_date", horizonEnd)
      .limit(1000),
    supabase
      .from("profiles")
      .select("daily_study_hours, weekly_study_days")
      .eq("id", userId)
      .maybeSingle(),
  ]);

  const error = missedRes.error || upcomingRes.error || profileRes.error;
  if (error) {
    console.error("[tasks] suggestion load failed:", error.code, error.message);
    return fail("Could not load your missed tasks. Try again.");
  }

  const missedTasks = missedRes.data ?? [];
  if (missedTasks.length === 0) {
    return {
      ok: true,
      moves: [],
      unplaced: [],
      empty: true,
      message: "You have no missed tasks.",
    };
  }

  const profile = profileRes.data ?? null;
  const hasDailyHours = profile?.daily_study_hours != null && Number(profile.daily_study_hours) > 0;
  const dailyMinutes = hasDailyHours
    ? Math.round(Number(profile.daily_study_hours) * 60)
    : DEFAULT_DAILY_MINUTES;
  const studyDays =
    Array.isArray(profile?.weekly_study_days) && profile.weekly_study_days.length > 0
      ? profile.weekly_study_days
      : [1, 2, 3, 4, 5, 6];

  const suggestion = buildRescheduleSuggestion({
    missedTasks,
    existingTasks: upcomingRes.data ?? [],
    today,
    dailyMinutes,
    studyDays,
    horizonDays: 60,
  });

  if (!suggestion) return fail("Could not build a suggestion. Try again.");

  return {
    ok: true,
    ...suggestion,
    usedDefaultDailyHours: !hasDailyHours,
  };
}

/** Apply a list of { id, scheduled_date } moves after ownership checks. */
export async function applyReschedule(input) {
  const parsed = rescheduleMovesSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const moves = parsed.data.moves;
  const ids = [...new Set(moves.map((move) => move.id))];

  const { data: rows, error: loadError } = await supabase
    .from("study_tasks")
    .select("id, is_completed, goal_id")
    .eq("user_id", userId)
    .in("id", ids);
  if (loadError) {
    console.error("[tasks] reschedule load failed:", loadError.code, loadError.message);
    return fail("Could not load the tasks. Try again.");
  }
  const found = new Map((rows ?? []).map((row) => [row.id, row]));
  if (ids.some((id) => !found.has(id))) {
    return fail("Some tasks were not found. Refresh the page and try again.");
  }
  if ([...found.values()].some((row) => row.is_completed)) {
    return fail("Completed tasks cannot be moved. Refresh the page and try again.");
  }

  let moved = 0;
  const goalIds = new Set();
  for (const move of moves) {
    const { error } = await supabase
      .from("study_tasks")
      .update({ scheduled_date: move.scheduled_date })
      .eq("id", move.id)
      .eq("user_id", userId);
    if (!error) {
      moved += 1;
      const goalId = found.get(move.id)?.goal_id;
      if (goalId) goalIds.add(goalId);
    } else {
      console.error("[tasks] reschedule move failed:", error.code, error.message);
    }
  }

  revalidateTaskPaths([...goalIds]);
  if (moved !== moves.length) {
    return {
      ok: false,
      moved,
      message: `Moved ${moved} of ${moves.length} tasks. Refresh and try again.`,
    };
  }
  return {
    ok: true,
    moved,
    message: `Rescheduled ${moved} ${moved === 1 ? "task" : "tasks"}.`,
  };
}
