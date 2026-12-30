"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned } from "@/lib/server/ownership";
import { fieldErrors } from "@/lib/validation/helpers";
import {
  goalIdSchema,
  goalSchema,
  goalStatusSchema,
  goalUpdateSchema,
  resolveGoalDeadline,
} from "@/lib/validation/goals";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

function revalidateGoalPaths(goalId) {
  for (const path of ["/goals", "/subjects", "/planner", "/dashboard"]) {
    revalidatePath(path);
  }
  if (goalId) revalidatePath(`/goals/${goalId}`);
}

function dedupeSubjects(list) {
  const seen = new Set();
  const out = [];
  for (const raw of list ?? []) {
    const name = String(raw).trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function goalPayload(data, deadline) {
  return {
    title: data.title,
    description: data.description || null,
    exam_name: data.exam_name || null,
    start_date: data.start_date,
    deadline,
    priority: data.priority,
    preparation_level: data.preparation_level || null,
    target_completion_percentage: data.target_completion_percentage,
    daily_study_hours: data.daily_study_hours ?? null,
    weekly_study_days: [...new Set(data.weekly_study_days)].sort((a, b) => a - b),
  };
}

/** Create an academic goal, plus optional starting subjects. */
export async function createGoal(input) {
  const parsed = goalSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const data = parsed.data;
  const deadline = resolveGoalDeadline(data);
  if (data.duration_type !== "none" && !deadline) {
    return fail("Could not work out the deadline. Check the start date and duration.", {
      deadline: "Check the start date and duration.",
    });
  }

  const { supabase, userId } = ctx;
  const { data: row, error } = await supabase
    .from("academic_goals")
    .insert({ ...goalPayload(data, deadline), user_id: userId, status: "active" })
    .select("id")
    .single();

  if (error) {
    console.error("[goals] create failed:", error.code, error.message);
    return fail(
      "Could not save the goal. Check that the SQL migrations have been run, then try again.",
    );
  }

  const names = dedupeSubjects(data.subjects);
  if (names.length > 0) {
    const rows = names.map((name, index) => ({
      user_id: userId,
      goal_id: row.id,
      name,
      color: null,
      position: index,
    }));
    const { error: subjectError } = await supabase.from("subjects").insert(rows);
    if (subjectError) {
      console.error("[goals] create subjects failed:", subjectError.code, subjectError.message);
      // Do not leave a goal without the subjects the student asked for.
      await supabase.from("academic_goals").delete().eq("id", row.id).eq("user_id", userId);
      return fail("Could not save the selected subjects. Try again.");
    }
  }

  revalidateGoalPaths(row.id);
  return {
    ok: true,
    goalId: row.id,
    message: "Goal created. Add subjects, topics and tasks next.",
  };
}

/** Update a goal. The owner check runs before the update. */
export async function updateGoal(input) {
  const parsed = goalUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const data = parsed.data;
  const deadline = resolveGoalDeadline(data);
  if (data.duration_type !== "none" && !deadline) {
    return fail("Could not work out the deadline. Check the start date and duration.", {
      deadline: "Check the start date and duration.",
    });
  }

  const { supabase, userId } = ctx;
  const existing = await fetchOwned(supabase, "academic_goals", data.id, userId, "id");
  if (existing.error) return fail("Could not load the goal. Try again.");
  if (!existing.row) return fail("Goal not found.");

  const { data: updated, error } = await supabase
    .from("academic_goals")
    .update(goalPayload(data, deadline))
    .eq("id", data.id)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();

  if (error) {
    console.error("[goals] update failed:", error.code, error.message);
    return fail("Could not update the goal. Try again.");
  }
  if (!updated) return fail("Goal not found.");

  revalidateGoalPaths(data.id);
  return { ok: true, message: "Goal updated." };
}

const STATUS_ACTIONS = {
  pause: { from: ["active"], to: "paused", done: "Goal paused." },
  resume: { from: ["paused"], to: "active", done: "Goal resumed." },
  archive: { from: ["active", "paused"], to: "archived", done: "Goal archived." },
  restore: { from: ["archived"], to: "active", done: "Goal restored." },
};

/** Pause, resume, archive or restore a goal. */
export async function setGoalStatus(input) {
  const parsed = goalStatusSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { id, action } = parsed.data;
  const existing = await fetchOwned(supabase, "academic_goals", id, userId, "id, status");
  if (existing.error) return fail("Could not load the goal. Try again.");
  if (!existing.row) return fail("Goal not found.");

  const rule = STATUS_ACTIONS[action];
  if (!rule || !rule.from.includes(existing.row.status)) {
    return fail(`This goal is ${existing.row.status} and cannot do that action.`);
  }

  const { error } = await supabase
    .from("academic_goals")
    .update({ status: rule.to })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) {
    console.error("[goals] status failed:", error.code, error.message);
    return fail("Could not update the goal status. Try again.");
  }

  revalidateGoalPaths(id);
  return { ok: true, status: rule.to, message: rule.done };
}

/**
 * Delete a goal. Subjects and topics cascade in the database; tasks for this
 * goal are deleted with it (study_tasks.goal_id ON DELETE CASCADE).
 */
export async function deleteGoal(input) {
  const parsed = goalIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { id } = parsed.data;
  const { data: deleted, error } = await supabase
    .from("academic_goals")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");
  if (error) {
    console.error("[goals] delete failed:", error.code, error.message);
    return fail("Could not delete the goal. Try again.");
  }
  if (!deleted || deleted.length === 0) return fail("Goal not found.");

  revalidateGoalPaths(id);
  return { ok: true, message: "Goal deleted." };
}
