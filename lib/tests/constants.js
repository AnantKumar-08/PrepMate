export const TEST_CATEGORIES = [
  { value: "full_length", label: "Full-length", badge: "accent" },
  { value: "subject", label: "Subject", badge: "success" },
  { value: "section", label: "Section", badge: "outline" },
  { value: "topic", label: "Topic", badge: "outline" },
  { value: "pyq", label: "Previous-year questions", badge: "warning" },
  { value: "custom", label: "Custom", badge: "neutral" },
];

export const TEST_CATEGORY_VALUES = TEST_CATEGORIES.map((category) => category.value);
export const TEST_CATEGORY_LABELS = Object.fromEntries(
  TEST_CATEGORIES.map((category) => [category.value, category.label]),
);
export const TEST_CATEGORY_BADGE = Object.fromEntries(
  TEST_CATEGORIES.map((category) => [category.value, category.badge]),
);

export const DATE_RANGE_OPTIONS = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
  { value: "180", label: "Last 6 months" },
  { value: "365", label: "Last year" },
  { value: "all", label: "All time" },
];

export const MAX_SUBJECT_SCORES = 30;
