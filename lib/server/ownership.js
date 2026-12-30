import "server-only";

/**
 * Server-side ownership checks.
 *
 * Row Level Security already hides other users' rows. These helpers add an
 * explicit owner filter and verify that referenced goal, subject and topic
 * ids belong to the signed-in user and to each other before a write.
 *
 * No client-supplied user id is ever trusted.
 */

/**
 * Fetch one row by id, limited to the signed-in user.
 * Returns { row, error } where error=true means the query itself failed.
 */
export async function fetchOwned(supabase, table, id, userId, select = "*") {
  const { data, error } = await supabase
    .from(table)
    .select(select)
    .eq("id", id)
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error(`[ownership] ${table} fetch failed:`, error.code, error.message);
    return { row: null, error: true };
  }
  return { row: data ?? null, error: false };
}

/**
 * Validate the goal/subject/topic links of a task and fill gaps from the
 * hierarchy (topic -> subject -> goal). Every id must belong to the user.
 *
 * Returns { refs } on success, or { error, errors? } on failure.
 */
export async function resolveTaskRefs(supabase, userId, input) {
  let goalId = input.goal_id || null;
  let subjectId = input.subject_id || null;
  let topicId = input.topic_id || null;

  if (topicId) {
    const { row: topic, error } = await fetchOwned(
      supabase,
      "topics",
      topicId,
      userId,
      "id, goal_id, subject_id",
    );
    if (error) return { error: "Could not load the selected topic. Try again." };
    if (!topic) {
      return {
        error: "The selected topic was not found.",
        errors: { topic_id: "Pick a topic from your own subjects." },
      };
    }
    if (subjectId && topic.subject_id !== subjectId) {
      return {
        error: "The topic does not match the subject.",
        errors: { topic_id: "That topic is not in the selected subject." },
      };
    }
    if (goalId && topic.goal_id !== goalId) {
      return {
        error: "The topic does not match the goal.",
        errors: { topic_id: "That topic is not in the selected goal." },
      };
    }
    subjectId = topic.subject_id;
    goalId = topic.goal_id;
  }

  if (subjectId) {
    const { row: subject, error } = await fetchOwned(
      supabase,
      "subjects",
      subjectId,
      userId,
      "id, goal_id",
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
    subjectId = subject.id;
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
  } else {
    subjectId = null;
    topicId = null;
  }

  return { refs: { goal_id: goalId, subject_id: subjectId, topic_id: topicId } };
}
