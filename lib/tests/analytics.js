import { formatDisplayDate } from "@/lib/goals/duration";
import { TEST_CATEGORY_LABELS } from "@/lib/tests/constants";

/**
 * Derived mock-test numbers (pure). Raw values are stored in the database;
 * score %, accuracy %, attempt rate, correct % and marks lost are always
 * calculated here, never stored twice.
 */

function num(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function round1(value) {
  return value == null ? null : Math.round(value * 10) / 10;
}

function count(value) {
  return Math.max(0, Math.trunc(num(value)));
}

/** All derived values for one test row. */
export function computeTestMetrics(test = {}) {
  const totalMarks = Math.max(0, num(test.total_marks));
  const score = Math.max(0, num(test.obtained_marks));
  const correct = count(test.correct_answers);
  const incorrect = count(test.incorrect_answers);
  const unattempted = count(test.unattempted);
  const attempted = correct + incorrect;
  const totalQuestions = attempted + unattempted;

  return {
    scorePercentage: totalMarks > 0 ? round1((score / totalMarks) * 100) : null,
    accuracyPercentage: attempted > 0 ? round1((correct / attempted) * 100) : null,
    attemptRatePercentage: totalQuestions > 0 ? round1((attempted / totalQuestions) * 100) : null,
    correctPercentage: totalQuestions > 0 ? round1((correct / totalQuestions) * 100) : null,
    marksLost: round1(totalMarks - score),
    totalQuestions,
    attempted,
    unattempted,
    correct,
    incorrect,
  };
}

/** Averages, best and lowest score across a list of tests. */
export function computeTestStats(tests = []) {
  const rows = tests.map((test) => ({ test, metrics: computeTestMetrics(test) }));

  const average = (key) => {
    const values = rows.map((row) => row.metrics[key]).filter((value) => value != null);
    if (values.length === 0) return null;
    return round1(values.reduce((sum, value) => sum + value, 0) / values.length);
  };

  let best = null;
  let lowest = null;
  for (const row of rows) {
    const score = row.metrics.scorePercentage;
    if (score == null) continue;
    if (!best || score > best.metrics.scorePercentage) best = row;
    if (!lowest || score < lowest.metrics.scorePercentage) lowest = row;
  }

  return {
    averageScore: average("scorePercentage"),
    averageAccuracy: average("accuracyPercentage"),
    averageAttemptRate: average("attemptRatePercentage"),
    best: best ? best.test : null,
    lowest: lowest ? lowest.test : null,
  };
}

/** Filter tests by date range, category and subject (including breakdown rows). */
export function filterTests(tests = [], scores = [], filters = {}) {
  const { from = null, to = null, subjectId = "", category = "" } = filters;

  return tests.filter((test) => {
    const date = typeof test.test_date === "string" ? test.test_date.slice(0, 10) : "";
    if (from && date < from) return false;
    if (to && date > to) return false;
    if (category && test.category !== category) return false;
    if (subjectId) {
      if (test.subject_id === subjectId) return true;
      if (scores.some((row) => row.mock_test_id === test.id && row.subject_id === subjectId)) {
        return true;
      }
      return false;
    }
    return true;
  });
}

/** Turn a date-range option value into { from, to } date strings. */
export function resolveDateRange(range, today) {
  const spans = { "30": 30, "90": 90, "180": 180, "365": 365 };
  const span = spans[range];
  if (!span) return { from: null, to: null };

  const ref = today
    ? new Date(`${String(today).slice(0, 10)}T00:00:00.000Z`)
    : new Date();
  if (Number.isNaN(ref.getTime())) return { from: null, to: null };

  const from = new Date(ref.getTime() - span * 86400000).toISOString().slice(0, 10);
  const to = ref.toISOString().slice(0, 10);
  return { from, to };
}

export function formatMinutes(minutes) {
  if (minutes == null) return "";
  const total = Math.max(0, Math.trunc(Number(minutes) || 0));
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** One point per test for the score/accuracy line chart, oldest first. */
export function buildScoreSeries(tests = []) {
  return tests
    .slice()
    .sort((a, b) => String(a.test_date).localeCompare(String(b.test_date)))
    .map((test) => {
      const metrics = computeTestMetrics(test);
      return {
        label: formatDisplayDate(String(test.test_date).slice(0, 10), "d MMM") || String(test.test_date),
        name: test.name,
        score: metrics.scorePercentage,
        accuracy: metrics.accuracyPercentage,
      };
    })
    .filter((row) => row.score != null || row.accuracy != null);
}

/**
 * Average score % and accuracy % per subject. Uses the per-subject breakdown
 * rows when they exist, and the test's own subject snapshot otherwise.
 */
export function buildSubjectPerformance(tests = [], scores = []) {
  const testIds = new Set(tests.map((test) => test.id));
  const testsWithBreakdown = new Set(
    scores.filter((row) => testIds.has(row.mock_test_id)).map((row) => row.mock_test_id),
  );
  const groups = new Map();

  const add = (name, row) => {
    const key = typeof name === "string" ? name.trim() : "";
    if (!key) return;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  };

  for (const row of scores) {
    if (!testIds.has(row.mock_test_id)) continue;
    add(row.subject_name, row);
  }
  for (const test of tests) {
    if (testsWithBreakdown.has(test.id)) continue;
    add(test.subject_name, test);
  }

  const out = [];
  for (const [name, rows] of groups) {
    let total = 0;
    let obtained = 0;
    let correct = 0;
    let attempted = 0;
    for (const row of rows) {
      total += num(row.total_marks);
      obtained += num(row.obtained_marks);
      correct += num(row.correct_answers);
      attempted += num(row.correct_answers) + num(row.incorrect_answers);
    }
    out.push({
      name,
      averageScore: total > 0 ? round1((obtained / total) * 100) : null,
      averageAccuracy: attempted > 0 ? round1((correct / attempted) * 100) : null,
    });
  }

  return out.sort((a, b) => (b.averageScore ?? -1) - (a.averageScore ?? -1));
}

/** Average score % and accuracy % per test category. */
export function buildCategoryComparison(tests = []) {
  const groups = new Map();
  for (const test of tests) {
    if (!test.category) continue;
    if (!groups.has(test.category)) groups.set(test.category, []);
    groups.get(test.category).push(test);
  }

  return [...groups.entries()]
    .map(([category, rows]) => {
      const stats = computeTestStats(rows);
      return {
        label: TEST_CATEGORY_LABELS[category] ?? category,
        averageScore: stats.averageScore,
        averageAccuracy: stats.averageAccuracy,
      };
    })
    .sort((a, b) => (b.averageScore ?? -1) - (a.averageScore ?? -1));
}
