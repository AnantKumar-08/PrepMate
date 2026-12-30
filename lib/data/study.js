import "server-only";

import { addDays, endOfMonth, endOfWeek, startOfMonth, startOfWeek } from "date-fns";
import { parseDateOnly, toDateString } from "@/lib/goals/duration";
import { decorateTasks } from "@/lib/planner/tasks";

/**
 * Read-only data loaders for Server Components. Every query is limited to
 * the signed-in user; RLS enforces the same rule in the database.
 */

const GOAL_COLUMNS =
  "id, user_id, title, description, exam_name, start_date, deadline, priority, preparation_level, target_completion_percentage, daily_study_hours, weekly_study_days, status, syllabus_id, created_at, updated_at";
const SUBJECT_COLUMNS = "id, goal_id, name, color, position";
const TOPIC_COLUMNS =
  "id, goal_id, subject_id, chapter_name, name, description, difficulty, importance, estimated_hours, position";
const TASK_SUMMARY_COLUMNS =
  "id, goal_id, subject_id, topic_id, title, description, scheduled_date, estimated_minutes, actual_minutes, priority, task_type, is_completed, completed_at, recurrence_rule, recurrence_until, recurrence_parent_id, notes";

function firstError(...results) {
  for (const result of results) {
    if (result?.error) return result.error;
  }
  return null;
}

function toLoadError(error) {
  return error ? { code: error.code, message: error.message } : null;
}

/** Goals + subjects + topics + tasks for the signed-in user (Phase 3 tables). */
export async function loadGoalsWorkspace(supabase, userId) {
  const [goalsRes, subjectsRes, topicsRes, tasksRes] = await Promise.all([
    supabase
      .from("academic_goals")
      .select(GOAL_COLUMNS)
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase
      .from("subjects")
      .select(SUBJECT_COLUMNS)
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    supabase
      .from("topics")
      .select(TOPIC_COLUMNS)
      .eq("user_id", userId)
      .order("position", { ascending: true }),
    supabase.from("study_tasks").select(TASK_SUMMARY_COLUMNS).eq("user_id", userId),
  ]);

  const error = toLoadError(firstError(goalsRes, subjectsRes, topicsRes, tasksRes));
  return {
    data: {
      goals: goalsRes.data ?? [],
      subjects: subjectsRes.data ?? [],
      topics: topicsRes.data ?? [],
      tasks: tasksRes.data ?? [],
    },
    error,
  };
}

/** One goal with its subjects, topics and full task rows. */
export async function loadGoalDetail(supabase, userId, goalId) {
  const goalRes = await supabase
    .from("academic_goals")
    .select(GOAL_COLUMNS)
    .eq("id", goalId)
    .eq("user_id", userId)
    .maybeSingle();

  if (goalRes.error) return { data: null, error: toLoadError(goalRes.error) };
  if (!goalRes.data) return { data: null, error: null };

  const [subjectsRes, topicsRes, tasksRes] = await Promise.all([
    supabase
      .from("subjects")
      .select(SUBJECT_COLUMNS)
      .eq("user_id", userId)
      .eq("goal_id", goalId)
      .order("position", { ascending: true }),
    supabase
      .from("topics")
      .select(TOPIC_COLUMNS)
      .eq("user_id", userId)
      .eq("goal_id", goalId)
      .order("position", { ascending: true }),
    supabase
      .from("study_tasks")
      .select("*")
      .eq("user_id", userId)
      .eq("goal_id", goalId)
      .order("scheduled_date", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);

  const error = toLoadError(firstError(subjectsRes, topicsRes, tasksRes));
  if (error) return { data: null, error };

  // Linked syllabus (name only) for the goal header link.
  let syllabus = null;
  if (goalRes.data.syllabus_id) {
    const syllabusRes = await supabase
      .from("syllabuses")
      .select("id, title, status")
      .eq("id", goalRes.data.syllabus_id)
      .eq("user_id", userId)
      .maybeSingle();
    if (syllabusRes.error) {
      console.error("[study] goal syllabus load failed:", syllabusRes.error.code, syllabusRes.error.message);
    } else {
      syllabus = syllabusRes.data ?? null;
    }
  }

  // Recent AI plan proposals for this goal (newest first). The table comes
  // from migration 0001; a failure here must not hide the goal itself.
  let proposals = [];
  const proposalsRes = await supabase
    .from("ai_plan_generations")
    .select("id, status, total_estimated_minutes, created_at, approved_at")
    .eq("user_id", userId)
    .eq("goal_id", goalId)
    .order("created_at", { ascending: false })
    .limit(8);
  if (proposalsRes.error) {
    console.error("[study] goal proposals load failed:", proposalsRes.error.code, proposalsRes.error.message);
  } else {
    proposals = proposalsRes.data ?? [];
  }

  return {
    data: {
      goal: goalRes.data,
      subjects: subjectsRes.data ?? [],
      topics: topicsRes.data ?? [],
      tasks: tasksRes.data ?? [],
      syllabus,
      proposals,
    },
    error: null,
  };
}

/**
 * Planner data for the visible range plus all missed tasks.
 * view: "day" | "week" | "month" | "list"
 */
export async function loadPlannerWorkspace(supabase, userId, { view, date, today }) {
  const todayDate = parseDateOnly(today) ?? new Date();
  const dateObj = parseDateOnly(date) ?? todayDate;

  let rangeStart;
  let rangeEnd;
  if (view === "week") {
    rangeStart = toDateString(startOfWeek(dateObj, { weekStartsOn: 1 }));
    rangeEnd = toDateString(endOfWeek(dateObj, { weekStartsOn: 1 }));
  } else if (view === "month") {
    rangeStart = toDateString(startOfWeek(startOfMonth(dateObj), { weekStartsOn: 1 }));
    rangeEnd = toDateString(endOfWeek(endOfMonth(dateObj), { weekStartsOn: 1 }));
  } else if (view === "list") {
    rangeStart = toDateString(addDays(todayDate, -60));
    rangeEnd = toDateString(addDays(todayDate, 180));
  } else {
    rangeStart = date;
    rangeEnd = date;
  }

  const [rangeRes, missedRes, goalsRes, subjectsRes, topicsRes, profileRes] = await Promise.all([
    supabase
      .from("study_tasks")
      .select("*")
      .eq("user_id", userId)
      .gte("scheduled_date", rangeStart)
      .lte("scheduled_date", rangeEnd)
      .order("scheduled_date", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(1000),
    supabase
      .from("study_tasks")
      .select("*")
      .eq("user_id", userId)
      .eq("is_completed", false)
      .lt("scheduled_date", today)
      .order("scheduled_date", { ascending: true })
      .limit(100),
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
      .select("id, subject_id, goal_id, chapter_name, name")
      .eq("user_id", userId)
      .order("name", { ascending: true }),
    supabase
      .from("profiles")
      .select("daily_study_hours, weekly_study_days")
      .eq("id", userId)
      .maybeSingle(),
  ]);

  const error = toLoadError(
    firstError(rangeRes, missedRes, goalsRes, subjectsRes, topicsRes, profileRes),
  );
  if (error) return { data: null, error };

  const byId = new Map();
  for (const task of missedRes.data ?? []) byId.set(task.id, task);
  for (const task of rangeRes.data ?? []) byId.set(task.id, task);

  const goals = goalsRes.data ?? [];
  const subjects = subjectsRes.data ?? [];
  const topics = topicsRes.data ?? [];
  const tasks = decorateTasks([...byId.values()], { goals, subjects, topics }, today);

  return {
    data: {
      tasks,
      goals,
      subjects,
      topics,
      profile: profileRes.data ?? null,
      rangeStart,
      rangeEnd,
    },
    error: null,
  };
}
