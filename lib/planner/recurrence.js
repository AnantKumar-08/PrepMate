import { eachDayOfInterval, format, getDate, getISODay } from "date-fns";
import { parseDateOnly, toDateString } from "@/lib/goals/duration";

/**
 * Simple repeating tasks.
 *
 * Stored rule formats (see migration 0005):
 *   daily
 *   weekdays              Monday to Friday
 *   weekly:1,3,5          ISO weekdays, 1 = Monday ... 7 = Sunday
 *   monthly:15            day of month
 *
 * A repeating task is a parent row (recurrence_rule + recurrence_until) plus
 * one child row per later matching date (recurrence_parent_id). Children
 * carry no rule. The parent row is the first occurrence.
 */

export const REPEAT_OPTIONS = [
  { value: "none", label: "Does not repeat" },
  { value: "daily", label: "Daily" },
  { value: "weekdays", label: "Weekdays (Mon to Fri)" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
];

export const REPEAT_VALUES = REPEAT_OPTIONS.map((option) => option.value);

export const MAX_RECURRENCE_DAYS = 366;
export const MAX_RECURRENCE_OCCURRENCES = 180;

const WEEKDAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function parseRecurrenceRule(rule) {
  if (typeof rule !== "string" || !rule) return null;
  if (rule === "daily") return { type: "daily" };
  if (rule === "weekdays") return { type: "weekdays" };
  if (rule.startsWith("weekly:")) {
    const days = [
      ...new Set(
        rule
          .slice(7)
          .split(",")
          .map(Number)
          .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7),
      ),
    ].sort((a, b) => a - b);
    return days.length > 0 ? { type: "weekly", days } : null;
  }
  if (rule.startsWith("monthly:")) {
    const day = Number(rule.slice(8));
    return Number.isInteger(day) && day >= 1 && day <= 31 ? { type: "monthly", day } : null;
  }
  return null;
}

/** Build a stored rule from the form choice and the task's first date. */
export function buildRecurrenceRule(repeat, dateStr) {
  const date = parseDateOnly(dateStr);
  if (!date) return null;
  switch (repeat) {
    case "daily":
      return "daily";
    case "weekdays":
      return "weekdays";
    case "weekly":
      return `weekly:${getISODay(date)}`;
    case "monthly":
      return `monthly:${getDate(date)}`;
    default:
      return null;
  }
}

/** Which form choice matches a stored rule. */
export function repeatChoiceFromRule(rule) {
  const parsed = parseRecurrenceRule(rule);
  return parsed ? parsed.type : "none";
}

function matchesRule(date, parsed) {
  if (parsed.type === "daily") return true;
  if (parsed.type === "weekdays") {
    const day = getISODay(date);
    return day >= 1 && day <= 5;
  }
  if (parsed.type === "weekly") return parsed.days.includes(getISODay(date));
  if (parsed.type === "monthly") return getDate(date) === parsed.day;
  return false;
}

/**
 * Every matching date from startDate to untilDate, both inclusive.
 * Returns an empty array when any input is invalid.
 */
export function expandRecurrenceDates({ startDate, rule, untilDate }) {
  const start = parseDateOnly(startDate);
  const until = parseDateOnly(untilDate);
  const parsed = parseRecurrenceRule(rule);
  if (!start || !until || !parsed || until < start) return [];

  const dates = [];
  for (const day of eachDayOfInterval({ start, end: until })) {
    if (matchesRule(day, parsed)) dates.push(toDateString(day));
  }
  return dates;
}

/** "Every week on Mon, Wed, Fri" for showing a stored rule. */
export function describeRecurrence(rule) {
  const parsed = parseRecurrenceRule(rule);
  if (!parsed) return null;
  if (parsed.type === "daily") return "Every day";
  if (parsed.type === "weekdays") return "Every weekday (Mon to Fri)";
  if (parsed.type === "weekly") {
    const days = parsed.days.map((n) => WEEKDAY_SHORT[n - 1]).join(", ");
    return parsed.days.length === 1 ? `Every week on ${days}` : `Every week on ${days}`;
  }
  return `Every month on day ${parsed.day}`;
}

/** Dynamic label for the repeat select, based on the current date. */
export function repeatLabel(choice, dateStr) {
  if (choice === "none") return "Does not repeat";
  if (choice === "daily") return "Every day";
  if (choice === "weekdays") return "Every weekday (Mon to Fri)";
  const date = parseDateOnly(dateStr);
  if (choice === "weekly") return date ? `Every week on ${format(date, "EEEE")}` : "Every week";
  if (choice === "monthly") return date ? `Every month on day ${getDate(date)}` : "Every month";
  return "Does not repeat";
}
