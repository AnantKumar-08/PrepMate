import { differenceInCalendarDays } from "date-fns";
import { parseDateOnly } from "@/lib/goals/duration";
import { PRIORITY_RANK } from "@/lib/planner/constants";

/**
 * A task is "missed" when it is still pending and its date is before today.
 * Missed is derived, never stored.
 */
export function isTaskMissed(task, today) {
  if (!task || task.is_completed) return false;
  if (!task.scheduled_date || !today) return false;
  return task.scheduled_date < today;
}

/** How many calendar days a missed task is overdue. */
export function daysOverdue(task, today) {
  if (!isTaskMissed(task, today)) return 0;
  const due = parseDateOnly(task.scheduled_date);
  const ref = parseDateOnly(today);
  if (!due || !ref) return 0;
  return Math.max(0, differenceInCalendarDays(ref, due));
}

/** Pending tasks first, then by priority, then by creation order. */
export function sortTasksForDay(tasks) {
  return [...tasks].sort((a, b) => {
    if (Boolean(a.is_completed) !== Boolean(b.is_completed)) return a.is_completed ? 1 : -1;
    const priority = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
    if (priority !== 0) return priority;
    return String(a.created_at ?? "").localeCompare(String(b.created_at ?? ""));
  });
}

/** Group tasks into a plain { "yyyy-MM-dd": [tasks] } object. */
export function groupTasksByDate(tasks) {
  const map = {};
  for (const task of tasks) {
    const key = task.scheduled_date;
    if (!key) continue;
    if (!map[key]) map[key] = [];
    map[key].push(task);
  }
  return map;
}

/**
 * Add readable names to task rows so the planner and dashboard do not need
 * to look them up again. Used on the server before passing data to clients.
 */
export function decorateTasks(tasks, { goals = [], subjects = [], topics = [] } = {}, today) {
  const goalMap = new Map(goals.map((g) => [g.id, g]));
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const topicMap = new Map(topics.map((t) => [t.id, t]));

  return tasks.map((task) => {
    const topic = task.topic_id ? topicMap.get(task.topic_id) : null;
    const subject = task.subject_id ? subjectMap.get(task.subject_id) : null;
    const goal = task.goal_id ? goalMap.get(task.goal_id) : null;
    return {
      ...task,
      goal_title: goal?.title ?? null,
      subject_name: subject?.name ?? null,
      topic_name: topic?.name ?? null,
      chapter_name: topic?.chapter_name ?? null,
      is_missed: today ? isTaskMissed(task, today) : false,
    };
  });
}
