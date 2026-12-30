"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned } from "@/lib/server/ownership";
import { fieldErrors } from "@/lib/validation/helpers";
import { testCreateSchema, testIdSchema, testUpdateSchema } from "@/lib/validation/tests";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

/**
 * Validate the goal and subject of a test. Every id must belong to the user.
 * A subject fills its goal when no goal was picked.
 */
async function resolveTestRefs(supabase, userId, data) {
  let goalId = data.goal_id || null;
  const subjectId = data.subject_id || null;
  let subjectName = null;

  if (subjectId) {
    const { row: subject, error } = await fetchOwned(
      supabase,
      "subjects",
      subjectId,
      userId,
      "id, goal_id, name",
    );
    if (error) return { error: "Could not load the selected subject. Try again." };
    if (!subject) {
      return {
        error: "The selected subject was not found.",
        errors: { subject_id: "Pick a subject from your own goals." },
      };
    }
    if (goalId && subject.goal_id !== goalId) {
      return {
        error: "The subject does not match the goal.",
        errors: { subject_id: "That subject is not in the selected goal." },
      };
    }
    goalId = subject.goal_id;
    subjectName = subject.name;
  }

  if (goalId) {
    const { row: goal, error } = await fetchOwned(supabase, "academic_goals", goalId, userId, "id");
    if (error) return { error: "Could not load the selected goal. Try again." };
    if (!goal) {
      return {
        error: "The selected goal was not found.",
        errors: { goal_id: "Pick one of your own goals." },
      };
    }
  }

  return { refs: { goal_id: goalId, subject_id: subjectId }, subjectName };
}

/** Validate the optional subject breakdown rows against the user's subjects. */
async function resolveSubjectScores(supabase, userId, goalId, rows) {
  const out = [];
  for (const row of rows) {
    const subjectId = row.subject_id || null;
    let name = row.subject_name.trim();
    if (subjectId) {
      const { row: subject, error } = await fetchOwned(
        supabase,
        "subjects",
        subjectId,
        userId,
        "id, goal_id, name",
      );
      if (error) return { error: "Could not load a subject from the breakdown. Try again." };
      if (!subject) return { error: "A subject in the breakdown was not found." };
      if (goalId && subject.goal_id !== goalId) {
        return { error: "A subject in the breakdown does not match the selected goal." };
      }
      name = subject.name;
    }
    out.push({
      subject_id: subjectId,
      subject_name: name,
      total_marks: row.total_marks,
      obtained_marks: row.obtained_marks,
      correct_answers: row.correct_answers,
      incorrect_answers: row.incorrect_answers,
      unattempted: row.unattempted,
    });
  }
  return { rows: out };
}

function testRow(data, refs, subjectName, userId) {
  return {
    user_id: userId,
    goal_id: refs.goal_id,
    subject_id: refs.subject_id,
    subject_name: subjectName,
    name: data.name,
    category: data.category,
    test_date: data.test_date,
    total_marks: data.total_marks,
    obtained_marks: data.obtained_marks,
    correct_answers: data.correct_answers,
    incorrect_answers: data.incorrect_answers,
    unattempted: data.unattempted,
    time_taken_minutes: data.time_taken_minutes,
    rank: data.rank,
    percentile: data.percentile,
    source: data.source || null,
    remarks: data.remarks || null,
  };
}

function scoreRows(testId, rows, userId) {
  return rows.map((row) => ({
    user_id: userId,
    mock_test_id: testId,
    subject_id: row.subject_id,
    subject_name: row.subject_name,
    total_marks: row.total_marks,
    obtained_marks: row.obtained_marks,
    correct_answers: row.correct_answers,
    incorrect_answers: row.incorrect_answers,
    unattempted: row.unattempted,
  }));
}

function revalidateTests() {
  revalidatePath("/tests");
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export async function createTest(input) {
  const parsed = testCreateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const resolved = await resolveTestRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  const scoreRes = await resolveSubjectScores(
    supabase,
    userId,
    resolved.refs.goal_id,
    data.subject_scores,
  );
  if (scoreRes.error) return fail(scoreRes.error);

  const { data: row, error } = await supabase
    .from("mock_tests")
    .insert(testRow(data, resolved.refs, resolved.subjectName, userId))
    .select("id")
    .single();
  if (error) {
    console.error("[tests] create failed:", error.code, error.message);
    return fail("Could not save the test. Check that the SQL migrations have been run, then try again.");
  }

  if (scoreRes.rows.length > 0) {
    const { error: scoreError } = await supabase
      .from("mock_test_subject_scores")
      .insert(scoreRows(row.id, scoreRes.rows, userId));
    if (scoreError) {
      console.error("[tests] create breakdown failed:", scoreError.code, scoreError.message);
      await supabase.from("mock_tests").delete().eq("id", row.id).eq("user_id", userId);
      return fail(
        scoreError.code === "23505"
          ? "Each subject can appear only once in the breakdown."
          : "Could not save the subject breakdown. Try again.",
      );
    }
  }

  revalidateTests();
  return { ok: true, testId: row.id, message: "Test saved." };
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

export async function updateTest(input) {
  const parsed = testUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const existingRes = await fetchOwned(supabase, "mock_tests", data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the test. Try again.");
  if (!existingRes.row) return fail("Test not found.");

  const resolved = await resolveTestRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  const scoreRes = await resolveSubjectScores(
    supabase,
    userId,
    resolved.refs.goal_id,
    data.subject_scores,
  );
  if (scoreRes.error) return fail(scoreRes.error);

  const { error } = await supabase
    .from("mock_tests")
    .update(testRow(data, resolved.refs, resolved.subjectName, userId))
    .eq("id", data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[tests] update failed:", error.code, error.message);
    return fail("Could not update the test. Try again.");
  }

  // Replace the subject breakdown: remove the old rows, then insert the new ones.
  const { error: deleteError } = await supabase
    .from("mock_test_subject_scores")
    .delete()
    .eq("mock_test_id", data.id)
    .eq("user_id", userId);
  if (deleteError) {
    console.error("[tests] breakdown clear failed:", deleteError.code, deleteError.message);
    revalidateTests();
    return fail("The test was saved, but the old subject breakdown could not be replaced. Edit it again to retry.");
  }

  if (scoreRes.rows.length > 0) {
    const { error: insertError } = await supabase
      .from("mock_test_subject_scores")
      .insert(scoreRows(data.id, scoreRes.rows, userId));
    if (insertError) {
      console.error("[tests] breakdown save failed:", insertError.code, insertError.message);
      revalidateTests();
      return fail(
        insertError.code === "23505"
          ? "The test was saved, but each subject can appear only once in the breakdown. Edit it again."
          : "The test was saved, but the subject breakdown could not be saved. Edit it again to retry.",
      );
    }
  }

  revalidateTests();
  return { ok: true, message: "Test updated." };
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export async function deleteTest(input) {
  const parsed = testIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const existingRes = await fetchOwned(supabase, "mock_tests", parsed.data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the test. Try again.");
  if (!existingRes.row) return fail("Test not found.");

  const { error } = await supabase
    .from("mock_tests")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[tests] delete failed:", error.code, error.message);
    return fail("Could not delete the test. Try again.");
  }

  revalidateTests();
  return { ok: true, message: "Test deleted." };
}
