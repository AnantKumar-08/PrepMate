import {
  addDays,
  addMonths,
  addWeeks,
  addYears,
  differenceInCalendarDays,
  format,
  isValid,
  parseISO,
} from "date-fns";

/**
 * Flexible goal duration.
 *
 * Only two dates are stored: start_date and deadline. deadline is NULL when
 * the goal has no fixed deadline. Everything else (total duration, elapsed
 * time, remaining time, days remaining) is computed from those two dates so
 * the numbers can never drift out of sync.
 */

export const DURATION_TYPES = [
  { value: "days", label: "Days" },
  { value: "weeks", label: "Weeks" },
  { value: "months", label: "Months" },
  { value: "years", label: "Years" },
  { value: "custom", label: "Custom end date" },
  { value: "none", label: "No fixed deadline" },
];

export const DURATION_LIMITS = {
  days: 3650,
  weeks: 520,
  months: 120,
  years: 10,
};

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

/** Parse a 'yyyy-MM-dd' string into a local Date, or null when invalid. */
export function parseDateOnly(value) {
  if (typeof value !== "string" || !DATE_ONLY.test(value)) return null;
  const date = parseISO(value);
  if (!isValid(date)) return null;
  // Reject dates that roll over, such as 2026-02-31.
  return format(date, "yyyy-MM-dd") === value ? date : null;
}

export function isValidDateString(value) {
  return parseDateOnly(value) !== null;
}

export function toDateString(date) {
  return format(date, "yyyy-MM-dd");
}

export function todayString(now = new Date()) {
  return format(now, "yyyy-MM-dd");
}

/** Friendly date label for a stored date string. */
export function formatDisplayDate(value, pattern = "d MMM yyyy") {
  const date = parseDateOnly(value);
  return date ? format(date, pattern) : "";
}

/**
 * Return the stored deadline for the chosen duration type.
 * "none" returns null. "custom" returns the picked end date.
 * Days/weeks/months/years are added to the start date.
 */
export function computeDeadline({ startDate, durationType, durationAmount, deadline }) {
  const start = parseDateOnly(startDate);
  if (!start) return null;
  if (durationType === "none") return null;
  if (durationType === "custom") {
    const end = parseDateOnly(deadline);
    return end ? toDateString(end) : null;
  }
  const amount = Number(durationAmount);
  if (!Number.isInteger(amount) || amount < 1) return null;

  let end;
  switch (durationType) {
    case "days":
      end = addDays(start, amount);
      break;
    case "weeks":
      end = addWeeks(start, amount);
      break;
    case "months":
      end = addMonths(start, amount);
      break;
    case "years":
      end = addYears(start, amount);
      break;
    default:
      return null;
  }
  return toDateString(end);
}

/**
 * Timeline for one goal, computed from start_date and deadline.
 *
 * totalDays     calendar days from start to deadline (0 when they are equal)
 * elapsedDays   days passed since start, capped at totalDays
 * remainingDays days left until the deadline, never negative
 * daysRemaining days left (negative when the deadline has passed)
 * isOverdue     true when the deadline is before today
 */
export function computeTimeline({ start_date, deadline }, today = todayString()) {
  const start = parseDateOnly(start_date);
  if (!start) return null;
  const end = parseDateOnly(deadline);
  const ref = parseDateOnly(today) ?? new Date();
  const rawElapsed = differenceInCalendarDays(ref, start);

  if (!end) {
    return {
      hasDeadline: false,
      startDate: start_date,
      deadline: null,
      totalDays: null,
      elapsedDays: Math.max(0, rawElapsed),
      remainingDays: null,
      daysRemaining: null,
      elapsedPercent: null,
      isOverdue: false,
      hasStarted: rawElapsed >= 0,
    };
  }

  const totalDays = Math.max(0, differenceInCalendarDays(end, start));
  const elapsedDays = Math.min(totalDays, Math.max(0, rawElapsed));
  const daysRemaining = differenceInCalendarDays(end, ref);
  const remainingDays = Math.max(0, daysRemaining);
  const elapsedPercent =
    totalDays > 0
      ? Math.round((elapsedDays / totalDays) * 100)
      : daysRemaining <= 0
        ? 100
        : 0;

  return {
    hasDeadline: true,
    startDate: start_date,
    deadline,
    totalDays,
    elapsedDays,
    remainingDays,
    daysRemaining,
    elapsedPercent: Math.max(0, Math.min(100, elapsedPercent)),
    isOverdue: daysRemaining < 0,
    hasStarted: rawElapsed >= 0,
  };
}

/** "1 day" / "N days" */
export function formatDayCount(days) {
  if (days == null) return "";
  const n = Math.max(0, Math.round(Number(days) || 0));
  return `${n} ${n === 1 ? "day" : "days"}`;
}

/** Short status line for a goal timeline. */
export function timelineStatusText(timeline) {
  if (!timeline) return "";
  if (!timeline.hasDeadline) {
    return timeline.hasStarted
      ? `Day ${timeline.elapsedDays + 1} with no fixed deadline`
      : "Starts in the future with no fixed deadline";
  }
  if (timeline.isOverdue) return `Overdue by ${formatDayCount(Math.abs(timeline.daysRemaining))}`;
  if (timeline.daysRemaining === 0) return "Deadline is today";
  return `${formatDayCount(timeline.daysRemaining)} remaining`;
}
