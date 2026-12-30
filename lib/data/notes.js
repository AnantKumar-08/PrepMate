import "server-only";

/**
 * Data loader for Notes & Bookmarks: notes, bookmarks and the goal, subject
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

const NOTE_COLUMNS =
  "id, goal_id, subject_id, topic_id, title, content, tags, is_pinned, created_at, updated_at";

const BOOKMARK_COLUMNS =
  "id, goal_id, subject_id, topic_id, title, url, description, tags, created_at, updated_at";

export async function loadNotesWorkspace(supabase, userId) {
  const [notesRes, bookmarksRes, goalsRes, subjectsRes, topicsRes] = await Promise.all([
    supabase
      .from("study_notes")
      .select(NOTE_COLUMNS)
      .eq("user_id", userId)
      .order("is_pinned", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(500),
    supabase
      .from("bookmarks")
      .select(BOOKMARK_COLUMNS)
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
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

  const error = toLoadError(firstError(notesRes, bookmarksRes, goalsRes, subjectsRes, topicsRes));
  return {
    data: {
      notes: notesRes.data ?? [],
      bookmarks: bookmarksRes.data ?? [],
      goals: goalsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
      topics: topicsRes.data ?? [],
    },
    error,
  };
}
