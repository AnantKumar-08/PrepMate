import { addDays, getISODay } from "date-fns";
import { parseDateOnly, toDateString } from "@/lib/goals/duration";
import { PRIORITY_RANK } from "@/lib/planner/constants";

export const DEFAULT_DAILY_MINUTES = 120;

/**
 * Build a suggested new schedule for missed tasks.
 *
 * Rules:
 * - Only study days from the student's profile are used.
 * - Each day has a capacity of dailyMinutes.
 * - Pending tasks already on a day use part of that capacity, so the
 *   suggestion does not overload the next day.
 * - Tasks are placed oldest first, then by priority.
 * - A task larger than one full day is placed on the study day with the most
 *   free room. Nothing else is added to that day unless room remains.
 * - Tasks that do not fit in the horizon are returned in `unplaced`.
 *
 * The result is a suggestion only. Nothing is saved until the student applies it.
 */
export function buildRescheduleSuggestion({
  missedTasks = [],
  existingTasks = [],
  today,
  dailyMinutes = DEFAULT_DAILY_MINUTES,
  studyDays = [1, 2, 3, 4, 5, 6],
  horizonDays = 60,
  maxMoves = 100,
}) {
  const start = parseDateOnly(today);
  if (!start) return null;

  const capacity =
    Number.isFinite(dailyMinutes) && dailyMinutes > 0
      ? Math.round(dailyMinutes)
      : DEFAULT_DAILY_MINUTES;
  const cleanStudyDays = [
    ...new Set(
      (Array.isArray(studyDays) ? studyDays : [])
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7),
    ),
  ].sort((a, b) => a - b);
  const effectiveStudyDays = cleanStudyDays.length > 0 ? cleanStudyDays : [1, 2, 3, 4, 5, 6];
  const studyDaySet = new Set(effectiveStudyDays);

  const missedIds = new Set(missedTasks.map((task) => task.id));

  // Minutes already planned on each upcoming day.
  const load = new Map();
  for (const task of existingTasks) {
    if (!task || task.is_completed || missedIds.has(task.id)) continue;
    if (!task.scheduled_date || task.scheduled_date < today) continue;
    const minutes = Math.max(0, Number(task.estimated_minutes) || 0);
    load.set(task.scheduled_date, (load.get(task.scheduled_date) ?? 0) + minutes);
  }

  const days = [];
  for (let i = 0; i < horizonDays; i += 1) {
    const date = addDays(start, i);
    if (!studyDaySet.has(getISODay(date))) continue;
    const key = toDateString(date);
    days.push({ date: key, remaining: Math.max(0, capacity - (load.get(key) ?? 0)) });
  }

  const queue = missedTasks
    .filter((task) => task && !task.is_completed && task.scheduled_date < today)
    .sort((a, b) => {
      if (a.scheduled_date !== b.scheduled_date) return a.scheduled_date < b.scheduled_date ? -1 : 1;
      const priority = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
      if (priority !== 0) return priority;
      return (Number(a.estimated_minutes) || 0) - (Number(b.estimated_minutes) || 0);
    })
    .slice(0, maxMoves);

  const moves = [];
  const unplaced = [];

  for (const task of queue) {
    const need = Math.max(1, Number(task.estimated_minutes) || 30);
    let target = days.find((day) => day.remaining >= need);
    if (!target && need > capacity) {
      target = days.reduce(
        (best, day) => (day.remaining > best.remaining ? day : best),
        days[0],
      );
    }
    if (!target) {
      unplaced.push({ id: task.id, title: task.title, scheduled_date: task.scheduled_date });
      continue;
    }
    target.remaining -= need;
    moves.push({
      id: task.id,
      title: task.title,
      from: task.scheduled_date,
      to: target.date,
      estimated_minutes: need,
      priority: task.priority ?? "medium",
    });
  }

  return {
    moves,
    unplaced,
    dailyMinutes: capacity,
    studyDays: effectiveStudyDays,
    horizonDays,
    fromDate: today,
  };
}
