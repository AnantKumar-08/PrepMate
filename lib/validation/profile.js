import { z } from "zod";

const optionalText = (max, message) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .default("");

export const EDUCATION_LEVELS = [
  { value: "", label: "Select level" },
  { value: "school", label: "School" },
  { value: "higher_secondary", label: "Higher secondary" },
  { value: "undergraduate", label: "Undergraduate" },
  { value: "postgraduate", label: "Postgraduate" },
  { value: "competitive_exam", label: "Competitive exam aspirant" },
  { value: "other", label: "Other" },
];

export const STUDY_SCHEDULES = [
  { value: "", label: "Select schedule" },
  { value: "morning", label: "Morning" },
  { value: "afternoon", label: "Afternoon" },
  { value: "evening", label: "Evening" },
  { value: "night", label: "Night" },
  { value: "flexible", label: "Flexible" },
];

export const PREPARATION_LEVELS = [
  { value: "", label: "Select level" },
  { value: "beginner", label: "Beginner — starting fresh" },
  { value: "intermediate", label: "Intermediate — know the basics" },
  { value: "advanced", label: "Advanced — revising mostly" },
];

// ISO weekday numbers: 1 = Monday ... 7 = Sunday.
export const WEEK_DAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 7, label: "Sun" },
];

export const profileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(80, "Use 80 characters or fewer."),
  education_level: z
    .enum(["", "school", "higher_secondary", "undergraduate", "postgraduate", "competitive_exam", "other"])
    .optional()
    .default(""),
  academic_year: optionalText(40, "Use 40 characters or fewer."),
  target_exam: optionalText(120, "Use 120 characters or fewer."),
  target_exam_date: z
    .string()
    .trim()
    .optional()
    .default("")
    .refine((value) => value === "" || /^\d{4}-\d{2}-\d{2}$/.test(value), "Use a valid date."),
  subjects: z
    .array(z.string().trim().min(1).max(60, "Use 60 characters or fewer per subject."))
    .max(20, "Add up to 20 subjects.")
    .optional()
    .default([]),
  daily_study_hours: z
    .number()
    .min(0.5, "Enter at least 0.5 hours.")
    .max(16, "Enter 16 hours or fewer.")
    .nullable()
    .optional()
    .default(null),
  weekly_study_days: z
    .array(z.number().int().min(1).max(7))
    .min(1, "Pick at least one study day.")
    .max(7),
  preferred_study_schedule: z
    .enum(["", "morning", "afternoon", "evening", "night", "flexible"])
    .optional()
    .default(""),
  preparation_level: z.enum(["", "beginner", "intermediate", "advanced"]).optional().default(""),
});
