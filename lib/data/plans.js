import "server-only";

import { loadSyllabusTree } from "@/lib/data/syllabus";

/**
 * Read-only loaders for the AI study-plan module. Every query is limited to
 * the signed-in user; Row Level Security enforces the same rule in the
 * database.
 */

const GOAL_COLUMNS =
  "id, title, description, exam_name, start_date, deadline, priority, preparation_level, target_completion_percentage, daily_study_hours, weekly_study_days, status, syllabus_id, created_at, updated_at";
const TOPIC_COLUMNS =
  "id, goal_id, subject_id, chapter_name, name, description, difficulty, importance, estimated_hours, position";
const GENERATION_LIST_COLUMNS =
  "id, status, total_estimated_minutes, created_at, approved_at";
const PLAN_ITEM_COLUMNS =
  "id, plan_day_id, topic_id, subject_name, chapter_name, task_title, task_type, estimated_minutes, priority, position";

function toLoadError(error) {
  return error ? { code: error.code, message: error.message } : null;
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * One goal with its subjects and topics. Each topic carries subject_name so
 * the builder and the AI prompt can group topics without more queries.
 */
export async function loadGoalPlanContext(supabase, userId, goalId) {
  const [goalRes, subjectsRes, topicsRes] = await Promise.all([
    supabase
      .from("academic_goals")
      .select(GOAL_COLUMNS)
      .eq("id", goalId)
      .eq("user_id", userId)
      .maybeSingle(),
    supabase
      .from("subjects")
      .select("id, name, color, position")
      .eq("user_id", userId)
      .eq("goal_id", goalId)
      .order("position", { ascending: true }),
    supabase
      .from("topics")
      .select(TOPIC_COLUMNS)
      .eq("user_id", userId)
      .eq("goal_id", goalId)
      .order("position", { ascending: true }),
  ]);

  if (goalRes.error) return { data: null, error: toLoadError(goalRes.error) };
  if (!goalRes.data) return { data: null, error: null };
  const error = toLoadError(subjectsRes.error || topicsRes.error);
  if (error) return { data: null, error };

  const subjects = subjectsRes.data ?? [];
  const subjectById = new Map(subjects.map((subject) => [subject.id, subject]));
  const subjectOrder = new Map(subjects.map((subject, index) => [subject.id, index]));
  const topics = [...(topicsRes.data ?? [])]
    .sort((a, b) => {
      const orderA = subjectOrder.get(a.subject_id) ?? 9999;
      const orderB = subjectOrder.get(b.subject_id) ?? 9999;
      if (orderA !== orderB) return orderA - orderB;
      return (a.position ?? 0) - (b.position ?? 0);
    })
    .map((topic) => ({
      ...topic,
      subject_name: subjectById.get(topic.subject_id)?.name ?? "",
    }));

  return { data: { goal: goalRes.data, subjects, topics }, error: null };
}

/** Recent plan proposals for one goal (newest first). */
export async function loadGoalProposals(supabase, userId, goalId, limit = 8) {
  const { data, error } = await supabase
    .from("ai_plan_generations")
    .select(GENERATION_LIST_COLUMNS)
    .eq("user_id", userId)
    .eq("goal_id", goalId)
    .order("created_at", { ascending: false })
    .limit(limit);
  return { data: data ?? [], error: toLoadError(error) };
}

/** Data for the plan builder of one goal. */
export async function loadPlanBuilder(supabase, userId, goalId) {
  const ctxRes = await loadGoalPlanContext(supabase, userId, goalId);
  if (ctxRes.error) return { data: null, error: ctxRes.error };
  if (!ctxRes.data) return { data: null, error: null };

  const [profileRes, proposalsRes] = await Promise.all([
    supabase
      .from("profiles")
      .select("daily_study_hours, weekly_study_days, preparation_level")
      .eq("id", userId)
      .maybeSingle(),
    loadGoalProposals(supabase, userId, goalId, 6),
  ]);
  const error = toLoadError(profileRes.error || proposalsRes.error);
  if (error) return { data: null, error };

  return {
    data: {
      goal: ctxRes.data.goal,
      topics: ctxRes.data.topics,
      profile: profileRes.data ?? null,
      proposals: proposalsRes.data ?? [],
    },
    error: null,
  };
}

/**
 * Approved syllabuses with at least one selected topic. Used by the
 * "New goal with AI" form to create a goal and its topics.
 */
export async function loadApprovedSyllabusesForPlanning(supabase, userId) {
  const syllabusesRes = await supabase
    .from("syllabuses")
    .select("id, title, exam_name")
    .eq("user_id", userId)
    .eq("status", "approved")
    .order("updated_at", { ascending: false })
    .limit(25);
  if (syllabusesRes.error) return { data: null, error: toLoadError(syllabusesRes.error) };

  const rows = syllabusesRes.data ?? [];
  const trees = await Promise.all(
    rows.map((row) => loadSyllabusTree(supabase, userId, row.id)),
  );
  const failed = trees.find((tree) => tree.error);
  if (failed) return { data: null, error: toLoadError(failed.error) };

  const list = rows
    .map((row, index) => {
      const topics = [];
      for (const subject of trees[index].data ?? []) {
        for (const chapter of subject.chapters ?? []) {
          for (const topic of chapter.topics ?? []) {
            if (!topic.is_selected) continue;
            topics.push({
              id: topic.id,
              name: topic.name,
              subjectName: subject.name,
              chapterName: chapter.name,
              difficulty: topic.difficulty ?? null,
              importance: topic.importance ?? null,
            });
          }
        }
      }
      return {
        id: row.id,
        title: row.title,
        exam_name: row.exam_name ?? null,
        topicCount: topics.length,
        topics,
      };
    })
    .filter((syllabus) => syllabus.topicCount > 0);

  return { data: list, error: null };
}

/** Goal list + approved syllabuses for the plan chooser page. */
export async function loadPlanChooser(supabase, userId) {
  const [goalsRes, topicsRes, generationsRes, syllabusesRes, profileRes] = await Promise.all([
    supabase
      .from("academic_goals")
      .select("id, title, exam_name, status, deadline, priority")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase.from("topics").select("id, goal_id").eq("user_id", userId),
    supabase
      .from("ai_plan_generations")
      .select("id, goal_id, status, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(100),
    loadApprovedSyllabusesForPlanning(supabase, userId),
    supabase.from("profiles").select("preparation_level").eq("id", userId).maybeSingle(),
  ]);

  const error = toLoadError(
    goalsRes.error ||
      topicsRes.error ||
      generationsRes.error ||
      syllabusesRes.error ||
      profileRes.error,
  );
  if (error) return { data: null, error };

  const topicCounts = new Map();
  for (const topic of topicsRes.data ?? []) {
    topicCounts.set(topic.goal_id, (topicCounts.get(topic.goal_id) ?? 0) + 1);
  }

  const proposedByGoal = new Map();
  for (const generation of generationsRes.data ?? []) {
    if (generation.status !== "proposed" || proposedByGoal.has(generation.goal_id)) continue;
    proposedByGoal.set(generation.goal_id, {
      id: generation.id,
      created_at: generation.created_at,
    });
  }

  return {
    data: {
      goals: (goalsRes.data ?? []).map((goal) => ({
        ...goal,
        topicCount: topicCounts.get(goal.id) ?? 0,
        proposed: proposedByGoal.get(goal.id) ?? null,
      })),
      syllabuses: syllabusesRes.data ?? [],
      defaultLevel: profileRes.data?.preparation_level ?? "",
    },
    error: null,
  };
}

/**
 * One plan proposal with its days, items, goal, goal topics and the task
 * counts needed by the approval dialog. Returns { data: null } when the
 * generation does not exist or belongs to another user.
 */
export async function loadPlanProposal(supabase, userId, generationId) {
  const generationRes = await supabase
    .from("ai_plan_generations")
    .select("*")
    .eq("id", generationId)
    .eq("user_id", userId)
    .maybeSingle();
  if (generationRes.error) return { data: null, error: toLoadError(generationRes.error) };
  if (!generationRes.data) return { data: null, error: null };
  const generation = generationRes.data;

  const ctxRes = await loadGoalPlanContext(supabase, userId, generation.goal_id);
  if (ctxRes.error) return { data: null, error: ctxRes.error };
  if (!ctxRes.data) return { data: null, error: null };

  const [daysRes, tasksRes] = await Promise.all([
    supabase
      .from("study_plan_days")
      .select("id, plan_date, is_locked, note")
      .eq("user_id", userId)
      .eq("generation_id", generationId)
      .order("plan_date", { ascending: true }),
    supabase
      .from("study_tasks")
      .select("id, is_completed, is_locked, source_plan_item_id")
      .eq("user_id", userId)
      .eq("goal_id", generation.goal_id)
      .not("source_plan_item_id", "is", null),
  ]);
  const error = toLoadError(daysRes.error || tasksRes.error);
  if (error) return { data: null, error };

  const days = daysRes.data ?? [];
  const itemsByDay = new Map();
  for (const part of chunk(days.map((day) => day.id), 50)) {
    const { data: rows, error: itemsError } = await supabase
      .from("study_plan_items")
      .select(PLAN_ITEM_COLUMNS)
      .eq("user_id", userId)
      .in("plan_day_id", part)
      .order("position", { ascending: true });
    if (itemsError) return { data: null, error: toLoadError(itemsError) };
    for (const row of rows ?? []) {
      if (!itemsByDay.has(row.plan_day_id)) itemsByDay.set(row.plan_day_id, []);
      itemsByDay.get(row.plan_day_id).push(row);
    }
  }

  const planTasks = tasksRes.data ?? [];
  const taskCounts = {
    total: planTasks.length,
    completed: planTasks.filter((task) => task.is_completed).length,
    locked: planTasks.filter((task) => task.is_locked && !task.is_completed).length,
    replaceable: planTasks.filter((task) => !task.is_completed && !task.is_locked).length,
  };

  return {
    data: {
      generation,
      goal: ctxRes.data.goal,
      topics: ctxRes.data.topics,
      days: days.map((day) => ({ ...day, items: itemsByDay.get(day.id) ?? [] })),
      taskCounts,
    },
    error: null,
  };
}
