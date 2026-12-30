export const PRIORITIES = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

export const TASK_TYPES = [
  { value: "learn", label: "Learn" },
  { value: "practice", label: "Practice" },
  { value: "revise", label: "Revise" },
  { value: "mock", label: "Mock test" },
  { value: "buffer", label: "Buffer" },
  { value: "other", label: "Other" },
];

export const PRIORITY_LABELS = Object.fromEntries(PRIORITIES.map((p) => [p.value, p.label]));
export const TASK_TYPE_LABELS = Object.fromEntries(TASK_TYPES.map((t) => [t.value, t.label]));

export const PRIORITY_RANK = { high: 3, medium: 2, low: 1 };

export const PRIORITY_BADGE = { high: "danger", medium: "warning", low: "neutral" };

export const TASK_TYPE_BADGE = {
  learn: "accent",
  practice: "success",
  revise: "outline",
  mock: "warning",
  buffer: "neutral",
  other: "neutral",
};

/** "45 min" / "1 h" / "1 h 30 min" */
export function formatMinutes(minutes) {
  const m = Math.max(0, Math.round(Number(minutes) || 0));
  if (m < 60) return `${m} min`;
  const hours = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}
