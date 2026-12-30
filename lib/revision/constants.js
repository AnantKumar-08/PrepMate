export const DEFAULT_REVISION_INTERVALS = [1, 3, 7, 14, 30];
export const MAX_REVISION_INTERVALS = 8;
export const MIN_INTERVAL_DAYS = 1;
export const MAX_INTERVAL_DAYS = 365;

export const INTERVAL_PRESETS = [1, 3, 7, 14, 30, 60];

export const REVISION_DISCLAIMER =
  "A spaced revision schedule is a guide. It helps you plan reviews, but it does not guarantee retention.";

/** Clean a stored or submitted interval list. Returns a sorted unique list. */
export function normalizeIntervals(list) {
  const source = Array.isArray(list) ? list : DEFAULT_REVISION_INTERVALS;
  const out = [
    ...new Set(
      source
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= MIN_INTERVAL_DAYS && n <= MAX_INTERVAL_DAYS),
    ),
  ].sort((a, b) => a - b);
  return out.slice(0, MAX_REVISION_INTERVALS);
}
