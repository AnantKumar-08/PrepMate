"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned } from "@/lib/server/ownership";
import { fieldErrors } from "@/lib/validation/helpers";
import {
  subjectCreateSchema,
  subjectDeleteSchema,
  subjectUpdateSchema,
  topicCreateSchema,
  topicDeleteSchema,
  topicUpdateSchema,
} from "@/lib/validation/subjects";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

function revalidateStudyPaths(goalId) {
  for (const path of ["/goals", "/subjects", "/planner", "/dashboard"]) {
    revalidatePath(path);
  }
  if (goalId) revalidatePath(`/goals/${goalId}`);
}

function duplicateErrors(error, field) {
  if (error?.code === "23505") {
    return field === "subject"
      ? { errors: { name: "You already have a subject with this name in this goal." }, message: "That subject already exists." }
      : { errors: { name: "That topic already exists in this subject." }, message: "That topic already exists." };
  }
  return null;
}

async function nextPosition(supabase, userId, table, parentColumn, parentId) {
  const { data, error } = await supabase
    .from(table)
    .select("position")
    .eq("user_id", userId)
    .eq(parentColumn, parentId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    console.error(`[subjects] position lookup failed:`, error.code, error.message);
    return 0;
  }
  return (data?.position ?? -1) + 1;
}

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------

export async function createSubject(input) {
  const parsed = subjectCreateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const goal = await fetchOwned(supabase, "academic_goals", data.goal_id, userId, "id");
  if (goal.error) return fail("Could not load the goal. Try again.");
  if (!goal.row) return fail("Goal not found.");

  const position = await nextPosition(supabase, userId, "subjects", "goal_id", data.goal_id);
  const { data: row, error } = await supabase
    .from("subjects")
    .insert({
      user_id: userId,
      goal_id: data.goal_id,
      name: data.name,
      color: data.color || null,
      position,
    })
    .select("id")
    .single();

  if (error) {
    const duplicate = duplicateErrors(error, "subject");
    if (duplicate) return fail(duplicate.message, duplicate.errors);
    console.error("[subjects] create failed:", error.code, error.message);
    return fail("Could not save the subject. Try again.");
  }

  revalidateStudyPaths(data.goal_id);
  return { ok: true, subjectId: row.id, message: "Subject added." };
}

export async function updateSubject(input) {
  const parsed = subjectUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;
  const existing = await fetchOwned(supabase, "subjects", data.id, userId, "id, goal_id");
  if (existing.error) return fail("Could not load the subject. Try again.");
  if (!existing.row) return fail("Subject not found.");

  const { error } = await supabase
    .from("subjects")
    .update({ name: data.name, color: data.color || null })
    .eq("id", data.id)
    .eq("user_id", userId);
  if (error) {
    const duplicate = duplicateErrors(error, "subject");
    if (duplicate) return fail(duplicate.message, duplicate.errors);
    console.error("[subjects] update failed:", error.code, error.message);
    return fail("Could not update the subject. Try again.");
  }

  revalidateStudyPaths(existing.row.goal_id);
  return { ok: true, message: "Subject updated." };
}

/**
 * Delete a subject. Topics in it are deleted (ON DELETE CASCADE). Tasks stay
 * in the planner but lose their subject and topic link (ON DELETE SET NULL).
 */
export async function deleteSubject(input) {
  const parsed = subjectDeleteSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const existing = await fetchOwned(supabase, "subjects", parsed.data.id, userId, "id, goal_id");
  if (existing.error) return fail("Could not load the subject. Try again.");
  if (!existing.row) return fail("Subject not found.");

  const { error } = await supabase
    .from("subjects")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[subjects] delete failed:", error.code, error.message);
    return fail("Could not delete the subject. Try again.");
  }

  revalidateStudyPaths(existing.row.goal_id);
  return { ok: true, message: "Subject deleted. Tasks linked to it are still in the planner." };
}

// ---------------------------------------------------------------------------
// Topics
// ---------------------------------------------------------------------------

function topicFieldsFrom(data) {
  return {
    name: data.name,
    chapter_name: data.chapter_name || null,
    description: data.description || null,
    difficulty: data.difficulty ?? null,
    importance: data.importance ?? null,
    estimated_hours: data.estimated_hours ?? null,
  };
}

export async function createTopic(input) {
  const parsed = topicCreateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const goal = await fetchOwned(supabase, "academic_goals", data.goal_id, userId, "id");
  if (goal.error) return fail("Could not load the goal. Try again.");
  if (!goal.row) return fail("Goal not found.");

  const subject = await fetchOwned(supabase, "subjects", data.subject_id, userId, "id, goal_id");
  if (subject.error) return fail("Could not load the subject. Try again.");
  if (!subject.row) return fail("Subject not found.");
  if (subject.row.goal_id !== data.goal_id) {
    return {
      ok: false,
      message: "That subject is not in the selected goal.",
      errors: { subject_id: "Pick a subject from this goal." },
    };
  }

  const position = await nextPosition(supabase, userId, "topics", "subject_id", data.subject_id);
  const { data: row, error } = await supabase
    .from("topics")
    .insert({
      user_id: userId,
      goal_id: data.goal_id,
      subject_id: data.subject_id,
      position,
      ...topicFieldsFrom(data),
    })
    .select("id")
    .single();

  if (error) {
    const duplicate = duplicateErrors(error, "topic");
    if (duplicate) return fail(duplicate.message, duplicate.errors);
    console.error("[topics] create failed:", error.code, error.message);
    return fail("Could not save the topic. Try again.");
  }

  revalidateStudyPaths(data.goal_id);
  return { ok: true, topicId: row.id, message: "Topic added." };
}

export async function updateTopic(input) {
  const parsed = topicUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;
  const existing = await fetchOwned(supabase, "topics", data.id, userId, "id, goal_id, subject_id");
  if (existing.error) return fail("Could not load the topic. Try again.");
  if (!existing.row) return fail("Topic not found.");

  const { error } = await supabase
    .from("topics")
    .update(topicFieldsFrom(data))
    .eq("id", data.id)
    .eq("user_id", userId);
  if (error) {
    const duplicate = duplicateErrors(error, "topic");
    if (duplicate) return fail(duplicate.message, duplicate.errors);
    console.error("[topics] update failed:", error.code, error.message);
    return fail("Could not update the topic. Try again.");
  }

  revalidateStudyPaths(existing.row.goal_id);
  return { ok: true, message: "Topic updated." };
}

/**
 * Delete a topic. Linked tasks stay in the planner but lose the topic link
 * (ON DELETE SET NULL), so their completion history is kept.
 */
export async function deleteTopic(input) {
  const parsed = topicDeleteSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const existing = await fetchOwned(supabase, "topics", parsed.data.id, userId, "id, goal_id, subject_id");
  if (existing.error) return fail("Could not load the topic. Try again.");
  if (!existing.row) return fail("Topic not found.");

  const { error } = await supabase
    .from("topics")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[topics] delete failed:", error.code, error.message);
    return fail("Could not delete the topic. Try again.");
  }

  revalidateStudyPaths(existing.row.goal_id);
  return { ok: true, message: "Topic deleted. Linked tasks stay in the planner." };
}
