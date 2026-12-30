"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned } from "@/lib/server/ownership";
import { syncGoalFromSyllabus, syncSyllabusStructure } from "@/lib/server/syllabus";
import { loadSyllabusTree } from "@/lib/data/syllabus";
import { fieldErrors } from "@/lib/validation/helpers";
import {
  blankSyllabusSchema,
  syllabusIdSchema,
  syllabusSaveSchema,
} from "@/lib/validation/syllabus";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

function revalidateSyllabusPaths(syllabusId, goalIds = []) {
  const paths = new Set(["/syllabus", "/goals", "/subjects", "/planner", "/dashboard"]);
  if (syllabusId) paths.add(`/syllabus/${syllabusId}`);
  for (const id of goalIds) {
    if (id) paths.add(`/goals/${id}`);
  }
  for (const path of paths) revalidatePath(path);
}

async function removeStoredFile(supabase, path) {
  if (!path) return;
  try {
    await supabase.storage.from("syllabi").remove([path]);
  } catch {
    // Best effort: the database row is already gone.
  }
}

/** Create an empty checklist (useful for scanned PDFs or manual entry). */
export async function createBlankSyllabus(input) {
  const parsed = blankSyllabusSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { data: row, error } = await supabase
    .from("syllabuses")
    .insert({
      user_id: userId,
      title: parsed.data.title,
      exam_name: null,
      goal_id: null,
      source_file_path: null,
      source_file_name: null,
      source_file_size: null,
      content_hash: null,
      extracted_text: null,
      page_count: null,
      extraction_confidence: null,
      analysis_notes: [],
      status: "draft",
    })
    .select("id")
    .single();

  if (error) {
    console.error("[syllabus] blank create failed:", error.code, error.message);
    return fail(
      "Could not create the checklist. Check that SQL migration 0006 was run, then try again.",
    );
  }

  revalidatePath("/syllabus");
  return { ok: true, id: row.id, message: "Blank checklist created." };
}

/** Delete a syllabus and its stored PDF. Goal topics and tasks are kept. */
export async function deleteSyllabus(input) {
  const parsed = syllabusIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { id } = parsed.data;

  const existing = await fetchOwned(
    supabase,
    "syllabuses",
    id,
    userId,
    "id, title, source_file_path, goal_id",
  );
  if (existing.error) return fail("Could not load the syllabus. Try again.");
  if (!existing.row) return fail("Syllabus not found.");

  const { data: deleted, error } = await supabase
    .from("syllabuses")
    .delete()
    .eq("id", id)
    .eq("user_id", userId)
    .select("id");
  if (error) {
    console.error("[syllabus] delete failed:", error.code, error.message);
    return fail("Could not delete the syllabus. Try again.");
  }
  if (!deleted || deleted.length === 0) return fail("Syllabus not found.");

  // The row is gone: removing the private file is best effort. Goals keep their
  // topics and tasks because the foreign keys use ON DELETE SET NULL.
  await removeStoredFile(supabase, existing.row.source_file_path);

  revalidateSyllabusPaths(id, [existing.row.goal_id]);
  return {
    ok: true,
    message: "Syllabus deleted. Goal topics and study history were kept.",
  };
}

/**
 * Save the reviewed checklist and approve it.
 * When a goal is chosen, selected topics are copied into the goal as real
 * topics and the goal is linked to this syllabus.
 */
export async function saveSyllabus(input) {
  const parsed = syllabusSaveSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const syllabusRes = await fetchOwned(
    supabase,
    "syllabuses",
    data.id,
    userId,
    "id, title, status, goal_id",
  );
  if (syllabusRes.error) return fail("Could not load the syllabus. Try again.");
  const syllabus = syllabusRes.row;
  if (!syllabus) return fail("Syllabus not found.");

  let goal = null;
  if (data.goal_id) {
    const goalRes = await fetchOwned(supabase, "academic_goals", data.goal_id, userId, "id, title");
    if (goalRes.error) return fail("Could not load the selected goal. Try again.");
    if (!goalRes.row) {
      return fail("Pick one of your own goals.", { goal_id: "Pick one of your own goals." });
    }
    goal = goalRes.row;
  }

  const existingTreeRes = await loadSyllabusTree(supabase, userId, data.id);
  if (existingTreeRes.error || !existingTreeRes.data) {
    return fail(
      "Could not load the current checklist. Check that SQL migration 0006 was run, then reload the page.",
    );
  }

  const synced = await syncSyllabusStructure(
    supabase,
    userId,
    data.id,
    existingTreeRes.data,
    data.subjects,
  );
  if (!synced.ok) return fail(synced.message);

  const { data: updated, error: updateError } = await supabase
    .from("syllabuses")
    .update({
      title: data.title,
      exam_name: data.exam_name || null,
      goal_id: data.goal_id,
      status: "approved",
    })
    .eq("id", data.id)
    .eq("user_id", userId)
    .select("id, status")
    .maybeSingle();
  if (updateError || !updated) {
    console.error("[syllabus] approve update failed:", updateError?.code, updateError?.message);
    return fail(
      "The checklist was saved, but the syllabus could not be approved. Reload the page and try again.",
    );
  }

  let warning = null;
  let linked = null;

  if (goal) {
    const linkedRes = await syncGoalFromSyllabus(supabase, userId, {
      goalId: goal.id,
      syllabusId: data.id,
      topics: synced.topics,
    });
    if (linkedRes.ok) {
      linked = linkedRes;
    } else {
      warning = linkedRes.message || "The selected topics could not be added to the goal.";
    }
  }

  // If the syllabus moved to another goal, unlink the old goal. Its topics and
  // tasks stay untouched.
  if (syllabus.goal_id && syllabus.goal_id !== data.goal_id) {
    const { error: unlinkError } = await supabase
      .from("academic_goals")
      .update({ syllabus_id: null })
      .eq("id", syllabus.goal_id)
      .eq("user_id", userId)
      .eq("syllabus_id", data.id);
    if (unlinkError) {
      console.error("[syllabus] old goal unlink failed:", unlinkError.code, unlinkError.message);
    }
  }

  revalidateSyllabusPaths(data.id, [data.goal_id, syllabus.goal_id]);

  if (warning) {
    return {
      ok: true,
      id: data.id,
      status: "approved",
      warning,
      message: "Syllabus approved, but the goal was not fully updated.",
    };
  }

  return {
    ok: true,
    id: data.id,
    status: "approved",
    linked: linked
      ? {
          addedTopics: linked.addedTopics,
          linkedTopics: linked.linkedTopics,
          createdSubjects: linked.createdSubjects,
          removedTopics: linked.removedTopics,
        }
      : null,
    message: goal
      ? `Syllabus approved and linked to "${goal.title}".`
      : "Syllabus approved.",
  };
}
