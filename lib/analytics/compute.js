import { addDays, differenceInCalendarDays, format } from "date-fns";
import {
  formatDisplayDate,
  parseDateOnly,
  toDateString,
  todayString,
} from "@/lib/goals/duration";
import { calculateProgress } from "@/lib/progress";
import { computeTestMetrics, computeTestStats } from "@/lib/tests/analytics";
import { MISTAKE_CATEGORIES } from "@/lib/mistakes/constants";

/**
 * Pure analytics calculations for the Analytics page. Every number is
 * derived from saved records passed in from the loader. Nothing is stored
 * twice and nothing is filled with sample data.
 */

export const ANALYTICS_RANGES = [
  { value: "7", label: "7 days", days: 7 },
  { value: "30", label: "30 days", days: 30 },
  { value: "90", label: "90 days", days: 90 },
  { value: "all", label: "All time", days: null },
];

const MASTERY_STATUSES = [
  { value: "not_started", label: "Not started" },
  { value: "learning", label: "Learning" },
  { value: "moderate", label: "Moderate" },
  { value: "strong", label: "Strong" },
  { value: "needs_revision", label: "Needs revision" },
];

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function sliceDate(value) {
  return typeof value === "string" ? value.slice(0, 10) : "";
}

/** Local date for a stored timestamp (focus started_at, task completed_at). */
function localDateOf(value) {
  if (typeof value !== "string" || !value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : format(date, "yyyy-MM-dd");
}

function inRange(dateValue, from, to) {
  const date = sliceDate(dateValue);
  if (!date || !parseDateOnly(date)) return false;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

/** Turn a range option into { from, to, days, label }. */
export function resolveAnalyticsRange(range, today = todayString()) {
  const option = ANALYTICS_RANGES.find((item) => item.value === range) ?? ANALYTICS_RANGES[1];
  const ref = parseDateOnly(today) ?? parseDateOnly(todayString());
  const to = toDateString(ref);
  if (!option.days) return { from: null, to, days: null, label: option.label };
  return {
    from: toDateString(addDays(ref, -(option.days - 1))),
    to,
    days: option.days,
    label: option.label,
  };
}

/** Current and longest streak of consecutive active days. */
function computeStreaks(activityDates, today) {
  if (activityDates.size === 0) return { current: 0, longest: 0 };

  const ref = parseDateOnly(today);
  let cursor = ref;
  if (!activityDates.has(toDateString(cursor))) cursor = addDays(cursor, -1);
  let current = 0;
  while (activityDates.has(toDateString(cursor))) {
    current += 1;
    cursor = addDays(cursor, -1);
  }

  const sorted = [...activityDates].filter((date) => parseDateOnly(date)).sort();
  let longest = 0;
  let run = 0;
  let previous = null;
  for (const date of sorted) {
    const parsed = parseDateOnly(date);
    if (previous && toDateString(addDays(previous, 1)) === date) run += 1;
    else run = 1;
    if (run > longest) longest = run;
    previous = parsed;
  }

  return { current, longest };
}

/**
 * Build every number and chart series for the chosen range.
 * workspace = { goals, subjects, topics, tasks, focusSessions, tests, mastery, mistakes, revisions }
 */
export function buildAnalytics(workspace = {}, { range = "30", today = todayString() } = {}) {
  const resolved = resolveAnalyticsRange(range, today);
  const { from, to } = resolved;

  const goals = workspace.goals ?? [];
  const subjects = workspace.subjects ?? [];
  const topics = workspace.topics ?? [];
  const tasks = workspace.tasks ?? [];
  const focusSessions = workspace.focusSessions ?? [];
  const tests = workspace.tests ?? [];
  const mastery = workspace.mastery ?? [];
  const mistakes = workspace.mistakes ?? [];

  const subjectMap = new Map(subjects.map((subject) => [subject.id, subject]));

  // --- Tasks in range ------------------------------------------------------
  const tasksInRange = tasks.filter((task) => inRange(task.scheduled_date, from, to));
  const completedTasks = tasksInRange.filter((task) => task.is_completed);
  const pendingTasks = tasksInRange.filter((task) => !task.is_completed);
  const missedTasks = pendingTasks.filter((task) => sliceDate(task.scheduled_date) < to);
  const completionRate =
    tasksInRange.length > 0
      ? Math.round((completedTasks.length / tasksInRange.length) * 100)
      : null;

  const subjectGroups = new Map();
  for (const task of tasksInRange) {
    const key =
      task.subject_id && subjectMap.has(task.subject_id) ? task.subject_id : "__none";
    const name = key === "__none" ? "No subject" : subjectMap.get(key).name;
    if (!subjectGroups.has(key)) {
      subjectGroups.set(key, { key, name, completed: 0, pending: 0 });
    }
    const group = subjectGroups.get(key);
    if (task.is_completed) group.completed += 1;
    else group.pending += 1;
  }
  const taskBySubject = [...subjectGroups.values()]
    .sort((a, b) => b.completed + b.pending - (a.completed + a.pending))
    .slice(0, 12);

  // --- Focus time in range -------------------------------------------------
  const focusInRange = focusSessions.filter((session) =>
    inRange(localDateOf(session.started_at), from, to),
  );
  const totalFocusMinutes = Math.round(
    focusInRange.reduce((sum, session) => sum + num(session.actual_minutes), 0),
  );

  // --- Active days and streaks (all history; active = focus or completed task)
  const allActivityDates = new Set();
  for (const session of focusSessions) {
    const date = localDateOf(session.started_at);
    if (parseDateOnly(date)) allActivityDates.add(date);
  }
  for (const task of tasks) {
    if (!task.is_completed) continue;
    const date = localDateOf(task.completed_at) || sliceDate(task.scheduled_date);
    if (parseDateOnly(date)) allActivityDates.add(date);
  }

  const rangeActivityDates = new Set();
  for (const session of focusInRange) {
    const date = localDateOf(session.started_at);
    if (parseDateOnly(date)) rangeActivityDates.add(date);
  }
  for (const task of completedTasks) {
    const date = localDateOf(task.completed_at) || sliceDate(task.scheduled_date);
    if (inRange(date, from, to)) rangeActivityDates.add(date);
  }

  const streaks = computeStreaks(allActivityDates, to);
  let rangeDays;
  if (resolved.days) {
    rangeDays = resolved.days;
  } else {
    const earliest = [...allActivityDates].sort()[0];
    const earliestDate = earliest ? parseDateOnly(earliest) : null;
    const refDate = parseDateOnly(to);
    rangeDays =
      earliestDate && refDate
        ? Math.max(1, differenceInCalendarDays(refDate, earliestDate) + 1)
        : 1;
  }

  // --- Study time by day (chart) -------------------------------------------
  const chartDays = resolved.days ?? 30;
  const chartTo = parseDateOnly(to) ?? new Date();
  const focusByDate = new Map();
  for (const session of focusInRange) {
    const date = localDateOf(session.started_at);
    focusByDate.set(date, (focusByDate.get(date) ?? 0) + num(session.actual_minutes));
  }
  const focusSeries = [];
  for (let i = chartDays - 1; i >= 0; i -= 1) {
    const date = toDateString(addDays(chartTo, -i));
    focusSeries.push({
      date,
      label: formatDisplayDate(date, chartDays > 14 ? "d MMM" : "EEE d"),
      minutes: Math.round(focusByDate.get(date) ?? 0),
    });
  }

  // --- Mock tests in range -------------------------------------------------
  const testsInRange = tests
    .filter((test) => inRange(test.test_date, from, to))
    .slice()
    .sort((a, b) => sliceDate(a.test_date).localeCompare(sliceDate(b.test_date)));
  const testStats = computeTestStats(testsInRange);
  const testSeries = testsInRange
    .map((test) => {
      const metrics = computeTestMetrics(test);
      const date = sliceDate(test.test_date);
      return {
        date,
        label: formatDisplayDate(date, "d MMM") || date,
        name: test.name,
        score: metrics.scorePercentage,
        accuracy: metrics.accuracyPercentage,
      };
    })
    .filter((row) => row.score != null || row.accuracy != null);

  // --- Mastery distribution ------------------------------------------------
  const masteryByTopic = new Map(mastery.map((row) => [row.topic_id, row]));
  const masteryCounts = new Map(MASTERY_STATUSES.map((status) => [status.value, 0]));
  for (const topic of topics) {
    const status = masteryByTopic.get(topic.id)?.status ?? "not_started";
    if (masteryCounts.has(status)) {
      masteryCounts.set(status, masteryCounts.get(status) + 1);
    }
  }
  const masterySeries = MASTERY_STATUSES.map((status) => ({
    value: status.value,
    label: status.label,
    count: masteryCounts.get(status.value),
  }));

  // --- Open mistakes by category ------------------------------------------
  const openMistakes = mistakes.filter((mistake) => !mistake.is_resolved);
  const mistakeCounts = new Map(MISTAKE_CATEGORIES.map((category) => [category.value, 0]));
  for (const mistake of openMistakes) {
    if (mistakeCounts.has(mistake.mistake_category)) {
      mistakeCounts.set(
        mistake.mistake_category,
        mistakeCounts.get(mistake.mistake_category) + 1,
      );
    }
  }
  const mistakesByCategory = MISTAKE_CATEGORIES.map((category) => ({
    value: category.value,
    label: category.label,
    count: mistakeCounts.get(category.value),
  }));

  // --- Goal progress (same formula as the dashboard) ------------------------
  const goalProgress = goals
    .filter((goal) => goal.status !== "archived")
    .map((goal) => {
      const goalTopics = topics.filter((topic) => topic.goal_id === goal.id);
      const goalTasks = tasks.filter((task) => task.goal_id === goal.id);
      const progress = calculateProgress({ topics: goalTopics, tasks: goalTasks, today: to });
      return {
        id: goal.id,
        title: goal.title,
        status: goal.status,
        percentage: progress.percentage,
        basis: progress.basis,
        completed: progress.completed,
        total: progress.total,
      };
    })
    .sort((a, b) => b.percentage - a.percentage);

  const hasAnyData =
    goals.length > 0 ||
    tasks.length > 0 ||
    focusSessions.length > 0 ||
    tests.length > 0 ||
    mistakes.length > 0;

  return {
    range: resolved,
    chartDays,
    hasAnyData,
    totals: {
      focusMinutes: totalFocusMinutes,
      focusSessions: focusInRange.length,
      tasksScheduled: tasksInRange.length,
      tasksCompleted: completedTasks.length,
      tasksPending: pendingTasks.length,
      tasksMissed: missedTasks.length,
      completionRate,
      activeDays: rangeActivityDates.size,
      rangeDays,
      currentStreak: streaks.current,
      longestStreak: streaks.longest,
      testsTaken: testsInRange.length,
      averageScore: testStats.averageScore,
      averageAccuracy: testStats.averageAccuracy,
    },
    focusSeries,
    taskBySubject,
    testSeries,
    masterySeries,
    mistakesByCategory,
    goalProgress,
  };
}
