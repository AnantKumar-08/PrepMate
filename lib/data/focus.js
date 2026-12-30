import "server-only";

/**
 * Data loader for Focus Mode: completed focus sessions and the goal, subject
 * and topic choices. Every query is limited to the signed-in user.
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

const SESSION_COLUMNS =
  "id, goal_id, subject_id, topic_id, started_at, ended_at, planned_minutes, actual_minutes, created_at";

export async function loadFocusWorkspace(supabase, userId) {
  const [sessionsRes, goalsRes, subjectsRes, topicsRes] = await Promise.all([
    supabase
      .from("focus_sessions")
      .select(SESSION_COLUMNS)
      .eq("user_id", userId)
      .order("started_at", { ascending: false })
      .limit(300),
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

  const error = toLoadError(firstError(sessionsRes, goalsRes, subjectsRes, topicsRes));
  return {
    data: {
      sessions: sessionsRes.data ?? [],
      goals: goalsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
      topics: topicsRes.data ?? [],
    },
    error,
  };
}
