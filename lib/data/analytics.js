import "server-only";

/**
 * Data loader for the Analytics page. Reads the real Phase 3, 6 and 7 tables
 * for the signed-in user. Every query is limited to the user; RLS enforces
 * the same rule in the database.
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

export async function loadAnalyticsWorkspace(supabase, userId) {
  const [
    goalsRes,
    subjectsRes,
    topicsRes,
    tasksRes,
    focusRes,
    testsRes,
    masteryRes,
    mistakesRes,
  ] = await Promise.all([
    supabase
      .from("academic_goals")
      .select("id, title, status")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("subjects")
      .select("id, goal_id, name")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
    supabase
      .from("topics")
      .select("id, goal_id, subject_id, name")
      .eq("user_id", userId)
      .limit(3000),
    supabase
      .from("study_tasks")
      .select("goal_id, subject_id, topic_id, scheduled_date, is_completed, completed_at")
      .eq("user_id", userId)
      .limit(5000),
    supabase
      .from("focus_sessions")
      .select("started_at, actual_minutes")
      .eq("user_id", userId)
      .order("started_at", { ascending: false })
      .limit(5000),
    supabase
      .from("mock_tests")
      .select(
        "name, test_date, total_marks, obtained_marks, correct_answers, incorrect_answers, unattempted",
      )
      .eq("user_id", userId)
      .order("test_date", { ascending: true })
      .limit(1000),
    supabase
      .from("topic_mastery")
      .select("topic_id, status")
      .eq("user_id", userId)
      .limit(3000),
    supabase
      .from("mistake_book")
      .select("mistake_category, is_resolved")
      .eq("user_id", userId)
      .limit(2000),
  ]);

  const error = toLoadError(
    firstError(goalsRes, subjectsRes, topicsRes, tasksRes, focusRes, testsRes, masteryRes, mistakesRes),
  );

  return {
    data: {
      goals: goalsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
      topics: topicsRes.data ?? [],
      tasks: tasksRes.data ?? [],
      focusSessions: focusRes.data ?? [],
      tests: testsRes.data ?? [],
      mastery: masteryRes.data ?? [],
      mistakes: mistakesRes.data ?? [],
    },
    error,
  };
}
