import "server-only";

/**
 * Data loader for the AI Study Assistant. Reads a snapshot of the signed-in
 * user's real records so answers can cite real numbers. Every query is
 * limited to the user; RLS enforces the same rule in the database.
 */

function firstError(...results) {
  for (const result of results) {
    if (result?.error) return result.error;
  }
  return null;
}

function toLoadError(error) {
  return error ? { code: error.code, message: error.message } : null;
}

export async function loadAssistantSnapshot(supabase, userId) {
  const [
    goalsRes,
    subjectsRes,
    topicsRes,
    tasksRes,
    focusRes,
    testsRes,
    revisionsRes,
    mistakesRes,
    masteryRes,
  ] = await Promise.all([
    supabase
      .from("academic_goals")
      .select("id, title, status, deadline")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("subjects")
      .select("id, goal_id, name")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
    supabase
      .from("topics")
      .select("id, goal_id, subject_id, name, importance, difficulty")
      .eq("user_id", userId)
      .limit(3000),
    supabase
      .from("study_tasks")
      .select(
        "goal_id, subject_id, topic_id, title, scheduled_date, estimated_minutes, priority, task_type, is_completed, completed_at",
      )
      .eq("user_id", userId)
      .limit(5000),
    supabase
      .from("focus_sessions")
      .select("started_at, actual_minutes")
      .eq("user_id", userId)
      .order("started_at", { ascending: false })
      .limit(3000),
    supabase
      .from("mock_tests")
      .select(
        "name, category, test_date, total_marks, obtained_marks, correct_answers, incorrect_answers, unattempted",
      )
      .eq("user_id", userId)
      .order("test_date", { ascending: false })
      .limit(100),
    supabase
      .from("revisions")
      .select("topic_id, scheduled_date, completed_at")
      .eq("user_id", userId)
      .limit(1000),
    supabase
      .from("mistake_book")
      .select("topic_id, question, mistake_category, created_at")
      .eq("user_id", userId)
      .eq("is_resolved", false)
      .order("created_at", { ascending: false })
      .limit(300),
    supabase
      .from("topic_mastery")
      .select("topic_id, status")
      .eq("user_id", userId)
      .limit(3000),
  ]);

  const error = toLoadError(
    firstError(
      goalsRes,
      subjectsRes,
      topicsRes,
      tasksRes,
      focusRes,
      testsRes,
      revisionsRes,
      mistakesRes,
      masteryRes,
    ),
  );

  return {
    data: {
      goals: goalsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
      topics: topicsRes.data ?? [],
      tasks: tasksRes.data ?? [],
      focusSessions: focusRes.data ?? [],
      tests: testsRes.data ?? [],
      revisions: revisionsRes.data ?? [],
      mistakes: mistakesRes.data ?? [],
      mastery: masteryRes.data ?? [],
    },
    error,
  };
}
