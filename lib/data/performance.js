import "server-only";

/**
 * Read-only data loaders for the Phase 6 modules: topic mastery, mock tests,
 * revision center and mistake book. Every query is limited to the signed-in
 * user; RLS enforces the same rule in the database.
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

const MASTERY_COLUMNS =
  "topic_id, status, attempted_questions, correct_answers, incorrect_answers, self_assessment, last_studied_at, last_revised_at, notes";

/** Goals, subjects, topics, task completion flags and mastery rows. */
export async function loadMasteryWorkspace(supabase, userId) {
  const [goalsRes, subjectsRes, topicsRes, tasksRes, masteryRes] = await Promise.all([
    supabase
      .from("academic_goals")
      .select("id, title, status, deadline, priority")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("subjects")
      .select("id, goal_id, name, color, position")
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    supabase
      .from("topics")
      .select("id, goal_id, subject_id, chapter_name, name, importance, difficulty")
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    supabase
      .from("study_tasks")
      .select("id, goal_id, subject_id, topic_id, is_completed")
      .eq("user_id", userId)
      .limit(5000),
    supabase.from("topic_mastery").select(MASTERY_COLUMNS).eq("user_id", userId),
  ]);

  const error = toLoadError(firstError(goalsRes, subjectsRes, topicsRes, tasksRes, masteryRes));
  return {
    data: {
      goals: goalsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
      topics: topicsRes.data ?? [],
      tasks: tasksRes.data ?? [],
      mastery: masteryRes.data ?? [],
    },
    error,
  };
}

const TEST_COLUMNS =
  "id, goal_id, subject_id, subject_name, name, category, test_date, total_marks, obtained_marks, correct_answers, incorrect_answers, unattempted, time_taken_minutes, rank, percentile, source, remarks, created_at";

/** Mock tests with subject score rows and goal/subject choices. */
export async function loadTestsWorkspace(supabase, userId) {
  const [testsRes, scoresRes, goalsRes, subjectsRes] = await Promise.all([
    supabase
      .from("mock_tests")
      .select(TEST_COLUMNS)
      .eq("user_id", userId)
      .order("test_date", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("mock_test_subject_scores")
      .select(
        "id, mock_test_id, subject_id, subject_name, total_marks, obtained_marks, correct_answers, incorrect_answers, unattempted",
      )
      .eq("user_id", userId)
      .limit(2000),
    supabase
      .from("academic_goals")
      .select("id, title, status")
      .eq("user_id", userId)
      .order("title", { ascending: true }),
    supabase
      .from("subjects")
      .select("id, goal_id, name")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
  ]);

  const error = toLoadError(firstError(testsRes, scoresRes, goalsRes, subjectsRes));
  return {
    data: {
      tests: testsRes.data ?? [],
      scores: scoresRes.data ?? [],
      goals: goalsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
    },
    error,
  };
}

/** Revisions with topics, mastery rows, unresolved mistakes and intervals. */
export async function loadRevisionWorkspace(supabase, userId) {
  const [revisionsRes, topicsRes, subjectsRes, goalsRes, masteryRes, mistakesRes, profileRes] =
    await Promise.all([
      supabase
        .from("revisions")
        .select("id, topic_id, scheduled_date, interval_days, completed_at, notes, created_at")
        .eq("user_id", userId)
        .order("scheduled_date", { ascending: true })
        .limit(500),
      supabase
        .from("topics")
        .select("id, goal_id, subject_id, chapter_name, name, importance")
        .eq("user_id", userId)
        .order("name", { ascending: true })
        .limit(2000),
      supabase
        .from("subjects")
        .select("id, goal_id, name")
        .eq("user_id", userId)
        .order("name", { ascending: true }),
      supabase
        .from("academic_goals")
        .select("id, title, status")
        .eq("user_id", userId)
        .order("created_at", { ascending: false }),
      supabase.from("topic_mastery").select(MASTERY_COLUMNS).eq("user_id", userId),
      supabase
        .from("mistake_book")
        .select("topic_id")
        .eq("user_id", userId)
        .eq("is_resolved", false)
        .not("topic_id", "is", null)
        .limit(2000),
      supabase.from("profiles").select("revision_intervals").eq("id", userId).maybeSingle(),
    ]);

  const error = toLoadError(
    firstError(revisionsRes, topicsRes, subjectsRes, goalsRes, masteryRes, mistakesRes, profileRes),
  );
  return {
    data: {
      revisions: revisionsRes.data ?? [],
      topics: topicsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
      goals: goalsRes.data ?? [],
      mastery: masteryRes.data ?? [],
      mistakes: mistakesRes.data ?? [],
      profile: profileRes.data ?? null,
    },
    error,
  };
}

const MISTAKE_COLUMNS =
  "id, goal_id, subject_id, topic_id, question, mistake_category, correct_explanation, source, is_resolved, resolved_at, created_at";

/** Mistake book rows with goal/subject/topic choices. */
export async function loadMistakesWorkspace(supabase, userId) {
  const [mistakesRes, goalsRes, subjectsRes, topicsRes] = await Promise.all([
    supabase
      .from("mistake_book")
      .select(MISTAKE_COLUMNS)
      .eq("user_id", userId)
      .order("is_resolved", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(500),
    supabase
      .from("academic_goals")
      .select("id, title, status")
      .eq("user_id", userId)
      .order("title", { ascending: true }),
    supabase
      .from("subjects")
      .select("id, goal_id, name")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
    supabase
      .from("topics")
      .select("id, goal_id, subject_id, chapter_name, name")
      .eq("user_id", userId)
      .order("name", { ascending: true })
      .limit(2000),
  ]);

  const error = toLoadError(firstError(mistakesRes, goalsRes, subjectsRes, topicsRes));
  return {
    data: {
      mistakes: mistakesRes.data ?? [],
      goals: goalsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
      topics: topicsRes.data ?? [],
    },
    error,
  };
}
