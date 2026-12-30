import { addDays } from "date-fns";
import { parseDateOnly, toDateString } from "@/lib/goals/duration";

/**
 * Revision schedule helpers (pure).
 *
 * A revision row is one review of one topic for one date.
 * completed_at NULL and scheduled_date < today = overdue.
 */

/** 'yyyy-MM-dd' date plus N days, or null for bad input. */
export function addIntervalDays(fromDate, days) {
  const start = parseDateOnly(fromDate);
  const n = Number(days);
  if (!start || !Number.isInteger(n) || n < 1) return null;
  return toDateString(addDays(start, n));
}

/** revised | overdue | due | upcoming */
export function revisionStatus(revision, today) {
  if (revision?.completed_at) return "revised";
  if (!revision?.scheduled_date) return "upcoming";
  if (today && revision.scheduled_date < today) return "overdue";
  if (today && revision.scheduled_date === today) return "due";
  return "upcoming";
}

export const REVISION_STATUS_LABELS = {
  overdue: "Overdue",
  due: "Due today",
  upcoming: "Upcoming",
  revised: "Revised",
};

export const REVISION_STATUS_BADGE = {
  overdue: "danger",
  due: "warning",
  upcoming: "neutral",
  revised: "success",
};

/**
 * Suggested priority from topic mastery, unresolved mistakes, last revision
 * date and topic importance. Returns a score and plain-language reasons.
 */
export function revisionPriority({
  masteryLevel = "not_started",
  unresolvedMistakes = 0,
  lastRevisedAt = null,
  importance = null,
  scheduledDate = null,
  today = null,
} = {}) {
  let score = 0;
  const reasons = [];

  const masteryPoints = {
    needs_revision: 40,
    learning: 25,
    not_started: 20,
    moderate: 10,
    strong: 0,
  };
  const masteryPoint = masteryPoints[masteryLevel] ?? 0;
  if (masteryPoint > 0) {
    score += masteryPoint;
    if (masteryLevel === "needs_revision") reasons.push("Marked as needs revision");
    else if (masteryLevel === "learning") reasons.push("Still learning");
    else if (masteryLevel === "not_started") reasons.push("Not started yet");
    else if (masteryLevel === "moderate") reasons.push("Moderate mastery");
  }

  const mistakes = Math.max(0, Math.trunc(Number(unresolvedMistakes) || 0));
  if (mistakes > 0) {
    score += Math.min(30, 10 + mistakes * 5);
    reasons.push(`${mistakes} unresolved ${mistakes === 1 ? "mistake" : "mistakes"} in the mistake book`);
  }

  if (!lastRevisedAt) {
    score += 10;
    reasons.push("Never revised before");
  }

  const importanceNumber = Number(importance);
  if (Number.isFinite(importanceNumber)) {
    if (importanceNumber >= 4) {
      score += 15;
      reasons.push("High importance topic");
    } else if (importanceNumber >= 3) {
      score += 5;
    }
  }

  if (scheduledDate && today) {
    if (scheduledDate < today) {
      score += 20;
      reasons.push("Revision is overdue");
    } else if (scheduledDate === today) {
      score += 10;
      reasons.push("Due today");
    }
  }

    return { score, reasons };
}

export const REVISION_PRIORITY_LABELS = [
  { value: "high", label: "High priority" },
  { value: "medium", label: "Medium priority" },
  { value: "low", label: "Low priority" },
];

export const REVISION_PRIORITY_BADGE = {
  high: "danger",
  medium: "warning",
  low: "neutral",
};


