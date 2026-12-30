/**
 * Topic mastery settings. All thresholds live here, in one place.
 * Change these values to tune how practice data and self-assessment combine.
 *
 * Rules (see lib/mastery/mastery.js):
 * - Accuracy only counts as practice data when attempted >= minAttempts.
 *   One wrong answer can never mark a topic as weak.
 * - A topic needs revision when there is enough data and accuracy is below
 *   weakAccuracy, or when the student rates understanding at or below
 *   weakSelfAssessment (1 = very weak ... 5 = very strong).
 * - Otherwise, accuracy and self-assessment make a 0..1 score. A score at or
 *   above strongScore is Strong; at or above moderateScore is Moderate;
 *   anything lower (with some activity) is Learning.
 */

export const MASTERY_THRESHOLDS = {
  minAttempts: 5,
  weakAccuracy: 0.5,
  moderateScore: 0.5,
  strongScore: 0.75,
  weakSelfAssessment: 2,
  accuracyWeight: 0.6,
  selfWeight: 0.4,
};

export const MASTERY_LEVELS = [
  { value: "not_started", label: "Not started", badge: "neutral" },
  { value: "learning", label: "Learning", badge: "outline" },
  { value: "moderate", label: "Moderate", badge: "accent" },
  { value: "strong", label: "Strong", badge: "success" },
  { value: "needs_revision", label: "Needs revision", badge: "warning" },
];

export const MASTERY_LEVEL_VALUES = MASTERY_LEVELS.map((level) => level.value);
export const MASTERY_LABELS = Object.fromEntries(
  MASTERY_LEVELS.map((level) => [level.value, level.label]),
);
export const MASTERY_BADGE = Object.fromEntries(
  MASTERY_LEVELS.map((level) => [level.value, level.badge]),
);

export const SELF_ASSESSMENT_OPTIONS = [
  { value: 1, label: "1 - Very weak" },
  { value: 2, label: "2 - Weak" },
  { value: 3, label: "3 - Okay" },
  { value: 4, label: "4 - Good" },
  { value: 5, label: "5 - Very strong" },
];

export const SELF_ASSESSMENT_LABELS = Object.fromEntries(
  SELF_ASSESSMENT_OPTIONS.map((option) => [option.value, option.label]),
);
