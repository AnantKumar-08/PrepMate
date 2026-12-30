"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { saveProfile } from "@/app/actions/profile";
import {
  EDUCATION_LEVELS,
  PREPARATION_LEVELS,
  STUDY_SCHEDULES,
  WEEK_DAYS,
  profileSchema,
} from "@/lib/validation/profile";
import { fieldErrors } from "@/lib/validation/helpers";
import { cn } from "@/lib/utils";

function parseSubjects(text) {
  const seen = new Set();
  const out = [];
  for (const part of text.split(/[,;\n]/)) {
    const name = part.trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function buildInitial(initial) {
  return {
    full_name: initial?.full_name ?? "",
    education_level: initial?.education_level ?? "",
    academic_year: initial?.academic_year ?? "",
    target_exam: initial?.target_exam ?? "",
    target_exam_date: initial?.target_exam_date ?? "",
    subjectsText: Array.isArray(initial?.subjects) ? initial.subjects.join(", ") : "",
    daily_study_hours: initial?.daily_study_hours != null ? String(initial.daily_study_hours) : "",
    weekly_study_days:
      Array.isArray(initial?.weekly_study_days) && initial.weekly_study_days.length > 0
        ? initial.weekly_study_days
        : [1, 2, 3, 4, 5, 6],
    preferred_study_schedule: initial?.preferred_study_schedule ?? "",
    preparation_level: initial?.preparation_level ?? "",
  };
}

/**
 * Profile editor used by onboarding and settings.
 * mode: "onboarding" redirects to the dashboard after save.
 * mode: "settings" stays on the page and shows a toast.
 */
export default function ProfileForm({ initial, mode = "settings" }) {
  const router = useRouter();
  const { toast } = useToast();
  const [values, setValues] = useState(() => buildInitial(initial));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  function clearError(key) {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function update(field) {
    return (event) => {
      const { value } = event.target;
      setValues((prev) => ({ ...prev, [field]: value }));
      clearError(field === "subjectsText" ? "subjects" : field);
    };
  }

  function toggleDay(day) {
    setValues((prev) => {
      const has = prev.weekly_study_days.includes(day);
      const next = has
        ? prev.weekly_study_days.filter((item) => item !== day)
        : [...prev.weekly_study_days, day].sort((a, b) => a - b);
      return { ...prev, weekly_study_days: next };
    });
    clearError("weekly_study_days");
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const payload = {
      full_name: values.full_name,
      education_level: values.education_level,
      academic_year: values.academic_year,
      target_exam: values.target_exam,
      target_exam_date: values.target_exam_date,
      subjects: parseSubjects(values.subjectsText),
      daily_study_hours:
        values.daily_study_hours === "" ? null : Number(values.daily_study_hours),
      weekly_study_days: [...values.weekly_study_days].sort((a, b) => a - b),
      preferred_study_schedule: values.preferred_study_schedule,
      preparation_level: values.preparation_level,
    };

    const parsed = profileSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result = await saveProfile(parsed.data, { onboarding: mode === "onboarding" });
        if (!result?.ok) {
          setFormError(result?.message || "Could not save your profile. Try again.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(result.message || "Profile saved.");
        router.refresh();
      } catch (error) {
        // Redirect errors from the server action are rethrown by Next.js and
        // never reach this branch in normal use.
        if (error?.digest?.startsWith?.("NEXT_REDIRECT")) throw error;
        setFormError("Could not save your profile. Try again.");
      }
    });
  }

  const busy = pending;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formError ? (
        <div
          role="alert"
          className="rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-sm leading-relaxed text-rose-200"
        >
          {formError}
        </div>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name" htmlFor="full_name" error={errors.full_name} className="sm:col-span-2">
          <Input
            id="full_name"
            name="full_name"
            autoComplete="name"
            placeholder="Your name"
            value={values.full_name}
            onChange={update("full_name")}
            aria-invalid={errors.full_name ? "true" : undefined}
            aria-describedby={errors.full_name ? "full_name-error" : undefined}
            disabled={busy}
            required
          />
        </Field>

        <Field label="Education level" htmlFor="education_level" optional>
          <Select
            id="education_level"
            name="education_level"
            value={values.education_level}
            onChange={update("education_level")}
            disabled={busy}
          >
            {EDUCATION_LEVELS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Academic year"
          htmlFor="academic_year"
          optional
          hint="For example: 2nd year, 2026 batch."
        >
          <Input
            id="academic_year"
            name="academic_year"
            placeholder="Current year or batch"
            value={values.academic_year}
            onChange={update("academic_year")}
            disabled={busy}
          />
        </Field>

        <Field label="Target examination" htmlFor="target_exam" optional>
          <Input
            id="target_exam"
            name="target_exam"
            placeholder="For example: GATE, CAT, semester exams"
            value={values.target_exam}
            onChange={update("target_exam")}
            disabled={busy}
          />
        </Field>

        <Field label="Target exam date" htmlFor="target_exam_date" optional error={errors.target_exam_date}>
          <Input
            id="target_exam_date"
            name="target_exam_date"
            type="date"
            value={values.target_exam_date}
            onChange={update("target_exam_date")}
            aria-invalid={errors.target_exam_date ? "true" : undefined}
            aria-describedby={errors.target_exam_date ? "target_exam_date-error" : undefined}
            disabled={busy}
          />
        </Field>

        <Field
          label="Subjects"
          htmlFor="subjects"
          optional
          error={errors.subjects}
          hint="Separate subjects with commas."
          className="sm:col-span-2"
        >
          <Input
            id="subjects"
            name="subjects"
            placeholder="Mathematics, Physics, Chemistry"
            value={values.subjectsText}
            onChange={update("subjectsText")}
            aria-invalid={errors.subjects ? "true" : undefined}
            aria-describedby={errors.subjects ? "subjects-error" : "subjects-hint"}
            disabled={busy}
          />
        </Field>

        <Field
          label="Daily available study hours"
          htmlFor="daily_study_hours"
          optional
          error={errors.daily_study_hours}
          hint="Hours per study day, for example 3 or 2.5."
        >
          <Input
            id="daily_study_hours"
            name="daily_study_hours"
            type="number"
            inputMode="decimal"
            min="0.5"
            max="16"
            step="0.5"
            placeholder="3"
            value={values.daily_study_hours}
            onChange={update("daily_study_hours")}
            aria-invalid={errors.daily_study_hours ? "true" : undefined}
            aria-describedby={
              errors.daily_study_hours ? "daily_study_hours-error" : "daily_study_hours-hint"
            }
            disabled={busy}
          />
        </Field>

        <Field label="Preferred study schedule" htmlFor="preferred_study_schedule" optional>
          <Select
            id="preferred_study_schedule"
            name="preferred_study_schedule"
            value={values.preferred_study_schedule}
            onChange={update("preferred_study_schedule")}
            disabled={busy}
          >
            {STUDY_SCHEDULES.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field
          label="Current preparation level"
          htmlFor="preparation_level"
          optional
          className="sm:col-span-2"
        >
          <Select
            id="preparation_level"
            name="preparation_level"
            value={values.preparation_level}
            onChange={update("preparation_level")}
            disabled={busy}
          >
            {PREPARATION_LEVELS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
        </Field>

        <fieldset className="sm:col-span-2">
          <legend className="text-sm font-medium text-ink">Weekly study days</legend>
          <p className="mt-0.5 text-xs text-ink-faint">Pick the days you can study each week.</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {WEEK_DAYS.map((day) => {
              const checked = values.weekly_study_days.includes(day.value);
              return (
                <label key={day.value} className="cursor-pointer">
                  <input
                    type="checkbox"
                    name="weekly_study_days"
                    value={day.value}
                    checked={checked}
                    onChange={() => toggleDay(day.value)}
                    disabled={busy}
                    className="peer sr-only"
                  />
                  <span
                    className={cn(
                      "flex h-10 min-w-12 items-center justify-center rounded-lg border px-3 text-xs font-medium transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas",
                      checked
                        ? "border-accent/50 bg-accent/10 text-accent"
                        : "border-line bg-panel/80 text-ink-muted hover:border-line-strong hover:text-ink",
                    )}
                  >
                    {day.label}
                  </span>
                </label>
              );
            })}
          </div>
          {errors.weekly_study_days ? (
            <p role="alert" className="mt-1.5 text-xs text-bad">
              {errors.weekly_study_days}
            </p>
          ) : null}
        </fieldset>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        <Button type="submit" loading={busy} size="lg">
          {busy
            ? "Saving…"
            : mode === "onboarding"
              ? "Save and continue"
              : "Save changes"}
        </Button>
        <p className="text-xs text-ink-faint">Only you can see this information.</p>
      </div>
    </form>
  );
}
