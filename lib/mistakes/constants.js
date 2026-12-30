export const MISTAKE_CATEGORIES = [
  { value: "concept", label: "Concept", badge: "danger" },
  { value: "calculation", label: "Calculation", badge: "warning" },
  { value: "silly", label: "Silly mistake", badge: "warning" },
  { value: "memory", label: "Memory", badge: "outline" },
  { value: "time_pressure", label: "Time pressure", badge: "outline" },
  { value: "other", label: "Other", badge: "neutral" },
];

export const MISTAKE_CATEGORY_VALUES = MISTAKE_CATEGORIES.map((category) => category.value);
export const MISTAKE_CATEGORY_LABELS = Object.fromEntries(
  MISTAKE_CATEGORIES.map((category) => [category.value, category.label]),
);
export const MISTAKE_CATEGORY_BADGE = Object.fromEntries(
  MISTAKE_CATEGORIES.map((category) => [category.value, category.badge]),
);
