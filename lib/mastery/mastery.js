import { MASTERY_THRESHOLDS } from "@/lib/mastery/constants";

/**
 * Topic mastery level (pure). Uses practice data and self-assessment.
 * Completion (done or pending) is separate: it comes from linked study tasks
 * through lib/progress.js and is never stored on the mastery row.
 */

function toCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.trunc(n);
}

function toSelfAssessment(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.min(5, Math.max(1, Math.round(n)));
}

export function computeMasteryLevel(input = {}) {
  const thresholds = MASTERY_THRESHOLDS;
  const attempted = toCount(input.attempted_questions);
  const correct = Math.min(attempted, toCount(input.correct_answers));
  const self = toSelfAssessment(input.self_assessment);
  const accuracy = attempted > 0 ? correct / attempted : null;
  const enoughData = attempted >= thresholds.minAttempts;
  const knownAccuracy = enoughData ? accuracy : null;

  const base = {
    attempted,
    correct,
    accuracy,
    accuracyPercent: accuracy == null ? null : Math.round(accuracy * 100),
    selfAssessment: self,
    enoughData,
  };

  if (attempted === 0 && self == null) {
    return { ...base, level: "not_started", score: null };
  }

  const weakByAccuracy = knownAccuracy != null && knownAccuracy < thresholds.weakAccuracy;
  const weakBySelf = self != null && self <= thresholds.weakSelfAssessment;
  if (weakByAccuracy || weakBySelf) {
    return { ...base, level: "needs_revision", score: null };
  }

  const accuracyScore = knownAccuracy;
  const selfScore = self != null ? (self - 1) / 4 : null;
  let score = null;
  if (accuracyScore != null && selfScore != null) {
    score = thresholds.accuracyWeight * accuracyScore + thresholds.selfWeight * selfScore;
  } else if (accuracyScore != null) {
    score = accuracyScore;
  } else if (selfScore != null) {
    score = selfScore;
  }

  let level = "learning";
  if (score != null) {
    if (score >= thresholds.strongScore) level = "strong";
    else if (score >= thresholds.moderateScore) level = "moderate";
  }
  return { ...base, level, score };
}

/** One-line reason text for the current level, shown under the form. */
export function masteryReasonText(result) {
  if (!result) return "";
  const thresholds = MASTERY_THRESHOLDS;
  if (result.level === "not_started") {
    return "No practice data or self-assessment yet.";
  }
  if (result.level === "needs_revision") {
    if (result.enoughData && result.accuracy < thresholds.weakAccuracy) {
      return `Accuracy is ${result.accuracyPercent}% across ${result.attempted} attempted questions.`;
    }
    return "Your self-assessment is weak. Practice this topic and revise it soon.";
  }
  if (result.selfAssessment == null) {
    return `From practice data: ${result.accuracyPercent}% accuracy across ${result.attempted} attempted questions.`;
  }
  if (!result.enoughData) {
    return `From your self-assessment. Practice data counts as a level after ${thresholds.minAttempts} attempted questions.`;
  }
  return `Combined score from ${result.accuracyPercent}% accuracy and self-assessment ${result.selfAssessment} of 5.`;
}

/**
 * Subject overview counts.
 * entries: [{ is_complete: boolean, level: string }]
 */
export function summarizeMastery(entries = []) {
  const counts = {
    total: entries.length,
    completed: 0,
    pending: 0,
    strong: 0,
    weak: 0,
    moderate: 0,
    learning: 0,
    notStarted: 0,
  };
  for (const entry of entries) {
    if (entry.is_complete) counts.completed += 1;
    else counts.pending += 1;
    if (entry.level === "strong") counts.strong += 1;
    else if (entry.level === "needs_revision") counts.weak += 1;
    else if (entry.level === "moderate") counts.moderate += 1;
    else if (entry.level === "learning") counts.learning += 1;
    else counts.notStarted += 1;
  }
  counts.completionPercentage =
    counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0;
  return counts;
}
