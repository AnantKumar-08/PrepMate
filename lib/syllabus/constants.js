/** Shared client/server constants for the syllabus module. */

export const MAX_PDF_MB = 15;
export const MAX_PDF_BYTES = MAX_PDF_MB * 1024 * 1024;

export const SYLLABUS_TABS = [
  { value: "all", label: "All" },
  { value: "draft", label: "Drafts" },
  { value: "approved", label: "Approved" },
];

export function formatFileSize(bytes) {
  const value = Number(bytes);
  if (!Number.isFinite(value) || value <= 0) return "0 KB";
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`;
  return `${(value / (1024 * 1024)).toFixed(1)} MB`;
}
