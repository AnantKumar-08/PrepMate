import { addDays, format } from "date-fns";
import { parseDateOnly, toDateString, todayString } from "@/lib/goals/duration";
import { calculateProgress } from "@/lib/progress";
import { computeTestMetrics, computeTestStats } from "@/lib/tests/analytics";
import { MISTAKE_CATEGORIES } from "@/lib/mistakes/constants";
import { formatMinutes } from "@/lib/planner/constants";

/**
 * Pure helpers that turn a database snapshot into a compact, factual summary
 * of the student's study data for the AI Study Assistant. The model receives
 * only this summary, never raw database ids or account details.
 */

const MASTERY_LABELS = {
  not_started: "Not started",
  learning: "Learning",
  moderate: "Moderate",
  strong: "Strong",
  needs_revision: "Needs revision",
};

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

function mistakeCategoryLabel(value) {
  return MISTAKE_CATEGORIES.find((category) => category.value === value)?.label ?? String(value ?? "Other");
}

export function buildAssistantContext(snapshot = {}, today = todayString()) {
  const goals = snapshot.goals ?? [];
  const subjects = snapshot.subjects ?? [];
  const topics = snapshot.topics ?? [];
  const tasks = snapshot.tasks ?? [];
  const focusSessions = snapshot.focusSessions ?? [];
  const tests = snapshot.tests ?? [];
  const revisions = snapshot.revisions ?? [];
  const mistakes = snapshot.mistakes ?? [];
  const mastery = snapshot.mastery ?? [];

  const refToday = parseDateOnly(today) ? today : todayString();
  const goalMap = new Map(goals.map((goal) => [goal.id, goal]));
  const subjectMap = new Map(subjects.map((subject) => [subject.id, subject]));
  const topicMap = new Map(topics.map((topic) => [topic.id, topic]));

  const goalSummaries = goals.map((goal) => {
    const goalTopics = topics.filter((topic) => topic.goal_id === goal.id);
    const goalTasks = tasks.filter((task) => task.goal_id === goal.id);
    const progress = calculateProgress({ topics: goalTopics, tasks: goalTasks, today: refToday });
    return {
      title: goal.title,
      status: goal.status,
      deadline: goal.deadline || null,
      progress_percent: progress.percentage,
      progress_detail:
        progress.basis === "topics"
          ? `${progress.completed} of ${progress.total} topics complete`
          : progress.basis === "tasks"
            ? `${progress.completed} of ${progress.total} tasks complete`
            : "no topics or tasks yet",
      pending_tasks: goalTasks.filter((task) => !task.is_completed).length,
      overdue_tasks: goalTasks.filter(
        (task) => !task.is_completed && sliceDate(task.scheduled_date) < refToday,
      ).length,
    };
  });

  const todayTasks = tasks
    .filter((task) => sliceDate(task.scheduled_date) === refToday)
    .slice(0, 12)
    .map((task) => ({
      title: task.title,
      done: Boolean(task.is_completed),
      minutes: num(task.estimated_minutes),
      priority: task.priority,
      type: task.task_type,
      goal: goalMap.get(task.goal_id)?.title ?? null,
      subject: subjectMap.get(task.subject_id)?.name ?? null,
    }));

  const pendingTasks = tasks.filter((task) => !task.is_completed);
  const overdueTasks = pendingTasks.filter(
    (task) => sliceDate(task.scheduled_date) < refToday,
  );

  const daysAgo = (days) => toDateString(addDays(parseDateOnly(refToday), -(days - 1)));
  const from7 = daysAgo(7);
  const from30 = daysAgo(30);
  const focusInWindow = (from) =>
    focusSessions.filter((session) => {
      const date = localDateOf(session.started_at);
      return date >= from && date <= refToday;
    });
  const sumMinutes = (sessions) =>
    Math.round(sessions.reduce((sum, session) => sum + num(session.actual_minutes), 0));

  const focusLast30 = focusInWindow(from30);
  const activeDaysLast7 = new Set();
  for (const session of focusInWindow(from7)) {
    const date = localDateOf(session.started_at);
    if (parseDateOnly(date)) activeDaysLast7.add(date);
  }
  for (const task of tasks) {
    if (!task.is_completed) continue;
    const date = localDateOf(task.completed_at) || sliceDate(task.scheduled_date);
    if (date >= from7 && date <= refToday && parseDateOnly(date)) activeDaysLast7.add(date);
  }

  const sortedTests = tests
    .slice()
    .sort((a, b) => sliceDate(b.test_date).localeCompare(sliceDate(a.test_date)));
  const testStats = computeTestStats(sortedTests);
  const recentTests = sortedTests.slice(0, 8).map((test) => {
    const metrics = computeTestMetrics(test);
    return {
      name: test.name,
      date: sliceDate(test.test_date),
      category: test.category,
      score_percent: metrics.scorePercentage,
      accuracy_percent: metrics.accuracyPercentage,
    };
  });

  const dueRevisions = revisions.filter(
    (revision) => !revision.completed_at && sliceDate(revision.scheduled_date) <= refToday,
  );
  const upcomingRevisions = revisions
    .filter((revision) => !revision.completed_at && sliceDate(revision.scheduled_date) > refToday)
    .sort((a, b) => sliceDate(a.scheduled_date).localeCompare(sliceDate(b.scheduled_date)))
    .slice(0, 5)
    .map((revision) => ({
      date: sliceDate(revision.scheduled_date),
      topic: topicMap.get(revision.topic_id)?.name ?? "Topic",
    }));

  const mistakeCounts = {};
  for (const category of MISTAKE_CATEGORIES) mistakeCounts[category.label] = 0;
  for (const mistake of mistakes) {
    const label = mistakeCategoryLabel(mistake.mistake_category);
    mistakeCounts[label] = (mistakeCounts[label] ?? 0) + 1;
  }
  const recentMistakes = mistakes.slice(0, 6).map((mistake) => ({
    question: String(mistake.question ?? "").replace(/\s+/g, " ").slice(0, 120),
    category: mistakeCategoryLabel(mistake.mistake_category),
    topic: topicMap.get(mistake.topic_id)?.name ?? null,
  }));

  const masteryByTopic = new Map(mastery.map((row) => [row.topic_id, row]));
  const masteryCounts = {};
  for (const label of Object.values(MASTERY_LABELS)) masteryCounts[label] = 0;
  const weakTopics = [];
  for (const topic of topics) {
    const row = masteryByTopic.get(topic.id);
    const status = row?.status ?? "not_started";
    const label = MASTERY_LABELS[status] ?? "Not started";
    masteryCounts[label] = (masteryCounts[label] ?? 0) + 1;
    if (status === "needs_revision" || status === "learning") {
      weakTopics.push({
        topic: topic.name,
        subject: subjectMap.get(topic.subject_id)?.name ?? null,
        mastery: label,
        importance: topic.importance ?? null,
        difficulty: topic.difficulty ?? null,
      });
    }
  }

  const subjectSummaries = subjects.map((subject) => {
    const subjectTopics = topics.filter((topic) => topic.subject_id === subject.id);
    const subjectTasks = tasks.filter(
      (task) =>
        task.subject_id === subject.id ||
        (task.topic_id && subjectTopics.some((topic) => topic.id === task.topic_id)),
    );
    return {
      name: subject.name,
      goal: goalMap.get(subject.goal_id)?.title ?? null,
      topics: subjectTopics.length,
      completed_tasks: subjectTasks.filter((task) => task.is_completed).length,
      pending_tasks: subjectTasks.filter((task) => !task.is_completed).length,
    };
  });

  return {
    today: refToday,
    goals: goalSummaries,
    subjects: subjectSummaries,
    today_tasks: todayTasks,
    pending_task_count: pendingTasks.length,
    overdue_task_count: overdueTasks.length,
    overdue_task_titles: overdueTasks.slice(0, 8).map((task) => ({
      title: task.title,
      scheduled_date: sliceDate(task.scheduled_date),
      subject: subjectMap.get(task.subject_id)?.name ?? null,
    })),
    focus: {
      today_minutes: sumMinutes(focusInWindow(refToday)),
      last_7_days_minutes: sumMinutes(focusInWindow(from7)),
      last_30_days_minutes: sumMinutes(focusLast30),
      last_30_days_sessions: focusLast30.length,
      active_days_last_7: activeDaysLast7.size,
    },
    mock_tests: {
      total_taken: sortedTests.length,
      average_score_percent: testStats.averageScore,
      average_accuracy_percent: testStats.averageAccuracy,
      recent: recentTests,
    },
    revisions: {
      due_or_overdue: dueRevisions.length,
      overdue: dueRevisions.filter(
        (revision) => sliceDate(revision.scheduled_date) < refToday,
      ).length,
      upcoming: upcomingRevisions,
    },
    mistakes: {
      open_count: mistakes.length,
      by_category: mistakeCounts,
      recent: recentMistakes,
    },
    mastery: {
      counts: masteryCounts,
      weak_topics: weakTopics.slice(0, 12),
    },
  };
}

/** Short counts shown in the "What the assistant can see" card. */
export function buildAssistantSummary(context) {
  if (!context) return [];
  const topicCount = Object.values(context.mastery?.counts ?? {}).reduce(
    (sum, value) => sum + num(value),
    0,
  );
  return [
    { label: "Goals", value: context.goals?.length ?? 0 },
    { label: "Subjects", value: context.subjects?.length ?? 0 },
    { label: "Topics", value: topicCount },
    { label: "Tasks today", value: context.today_tasks?.length ?? 0 },
    { label: "Pending tasks", value: context.pending_task_count ?? 0 },
    { label: "Overdue tasks", value: context.overdue_task_count ?? 0 },
    { label: "Focus last 7 days", value: formatMinutes(context.focus?.last_7_days_minutes ?? 0) },
    { label: "Mock tests", value: context.mock_tests?.total_taken ?? 0 },
    { label: "Open mistakes", value: context.mistakes?.open_count ?? 0 },
    { label: "Revisions due", value: context.revisions?.due_or_overdue ?? 0 },
  ];
}
