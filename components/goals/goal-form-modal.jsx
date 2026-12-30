"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { createGoal, updateGoal } from "@/app/actions/goals";
import { goalSchema, goalUpdateSchema } from "@/lib/validation/goals";
import { fieldErrors } from "@/lib/validation/helpers";
import { PREPARATION_LEVELS, WEEK_DAYS } from "@/lib/validation/profile";
import {
  DURATION_TYPES,
  computeDeadline,
  computeTimeline,
  formatDayCount,
  formatDisplayDate,
  parseDateOnly,
  toDateString,
} from "@/lib/goals/duration";
import { addDays } from "date-fns";
import { cn } from "@/lib/utils";

const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const DURATION_HINTS = {
  days: "Days from the start date, for example 30.",
  weeks: "Weeks from the start date, for example 8.",
  months: "Months from the start date, for example 6.",
  years: "Years from the start date, for example 1.",
  custom: "Pick any end date on or after the start date.",
  none: "No end date. The goal stays open until you pause, archive or delete it.",
};

function needsAmount(type) {
  return type === "days" || type === "weeks" || type === "months" || type === "years";
}

function buildInitial(goal, today) {
  if (!goal) {
    return {
      title: "",
      description: "",
      exam_name: "",
      start_date: today,
      duration_type: "days",
      duration_amount: "30",
      deadline: "",
      priority: "medium",
      preparation_level: "",
      target_completion_percentage: "100",
      daily_study_hours: "",
      weekly_study_days: [1, 2, 3, 4, 5, 6],
      customSubjects: "",
    };
  }
  return {
    title: goal.title ?? "",
    description: goal.description ?? "",
    exam_name: goal.exam_name ?? "",
    start_date: goal.start_date ?? today,
    duration_type: goal.deadline ? "custom" : "none",
    duration_amount: goal.deadline ? "" : "30",
    deadline: goal.deadline ?? "",
    priority: goal.priority ?? "medium",
    preparation_level: goal.preparation_level ?? "",
    target_completion_percentage: String(goal.target_completion_percentage ?? 100),
    daily_study_hours: goal.daily_study_hours != null ? String(goal.daily_study_hours) : "",
    weekly_study_days:
      Array.isArray(goal.weekly_study_days) && goal.weekly_study_days.length > 0
        ? goal.weekly_study_days
        : [1, 2, 3, 4, 5, 6],
    customSubjects: "",
  };
}

function parseSubjectText(text) {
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

function dedupeNames(names) {
  const seen = new Set();
  const out = [];
  for (const raw of names) {
    const name = String(raw).trim().replace(/\s+/g, " ");
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

/**
 * Create or edit an academic goal. Rendered only while open so the form
 * starts from fresh values each time.
 */
export default function GoalFormModal({
  open,
  onClose,
  mode = "create",
  goal = null,
  defaultSubjects = [],
  today,
  onSaved,
}) {
  const { toast } = useToast();
  const formId = useId();
  const [values, setValues] = useState(() => buildInitial(goal, today));
  const [selectedSubjects, setSelectedSubjects] = useState(() =>
    mode === "create" ? dedupeNames(defaultSubjects).slice(0, 30) : [],
  );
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
      clearError(field);
    };
  }

  function changeDurationType(event) {
    const nextType = event.target.value;
    setValues((prev) => {
      const next = { ...prev, duration_type: nextType };
      if (needsAmount(nextType) && !prev.duration_amount) {
        next.duration_amount = nextType === "days" ? "30" : nextType === "weeks" ? "8" : "6";
      }
      if (nextType === "custom" && !prev.deadline) {
        const start = parseDateOnly(prev.start_date);
        if (start) next.deadline = toDateString(addDays(start, 30));
      }
      return next;
    });
    clearError("duration_type");
    clearError("duration_amount");
    clearError("deadline");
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

  function toggleSubject(name) {
    setSelectedSubjects((prev) =>
      prev.some((item) => item.toLowerCase() === name.toLowerCase())
        ? prev.filter((item) => item.toLowerCase() !== name.toLowerCase())
        : [...prev, name],
    );
  }

  // Live preview of the stored deadline.
  let deadlinePreview = "Pick valid dates to see the deadline.";
  if (values.duration_type === "none") {
    deadlinePreview = "No fixed deadline. The goal stays open until you pause, archive or delete it.";
  } else {
    const computed = computeDeadline({
      startDate: values.start_date,
      durationType: values.duration_type,
      durationAmount: values.duration_amount,
      deadline: values.deadline,
    });
    if (computed) {
      const timeline = computeTimeline({ start_date: values.start_date, deadline: computed }, today);
      deadlinePreview = `Ends on ${formatDisplayDate(computed, "d MMM yyyy")} · ${
        timeline ? formatDayCount(timeline.totalDays) : ""
      } from the start date.`;
    }
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const combinedSubjects =
      mode === "create"
        ? dedupeNames([...selectedSubjects, ...parseSubjectText(values.customSubjects)]).slice(0, 30)
        : [];

    const payload = {
      title: values.title,
      description: values.description,
      exam_name: values.exam_name,
      start_date: values.start_date,
      duration_type: values.duration_type,
      duration_amount: needsAmount(values.duration_type)
        ? values.duration_amount === ""
          ? null
          : Number(values.duration_amount)
        : null,
      deadline: values.duration_type === "custom" ? values.deadline || null : null,
      priority: values.priority,
      preparation_level: values.preparation_level,
      target_completion_percentage:
        values.target_completion_percentage === ""
          ? NaN
          : Number(values.target_completion_percentage),
      daily_study_hours:
        values.daily_study_hours === "" ? null : Number(values.daily_study_hours),
      weekly_study_days: [...new Set(values.weekly_study_days)].sort((a, b) => a - b),
      subjects: combinedSubjects,
    };

    const parsed =
      mode === "create"
        ? goalSchema.safeParse(payload)
        : goalUpdateSchema.safeParse({ ...payload, id: goal.id });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result =
          mode === "create" ? await createGoal(parsed.data) : await updateGoal(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not save the goal. Try again.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(result.message || "Goal saved.");
        onSaved?.(result);
        onClose?.();
      } catch (error) {
        if (error?.digest?.startsWith?.("NEXT_REDIRECT")) throw error;
        setFormError("Could not save the goal. Try again.");
      }
    });
  }

  const busy = pending;

  return (
    <Modal
      open={open}
      onClose={busy ? () => {} : onClose}
      title={mode === "create" ? "Create goal" : "Edit goal"}
      description={
        mode === "create"
          ? "Set what you are preparing for and how much time you have."
          : "Change the goal details or adjust the deadline."
      }
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={busy}>
            {busy ? "Saving…" : mode === "create" ? "Create goal" : "Save changes"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-sm leading-relaxed text-rose-200"
          >
            {formError}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Goal title"
            htmlFor="goal-title"
            error={errors.title}
            className="sm:col-span-2"
          >
            <Input
              id="goal-title"
              data-autofocus
              value={values.title}
              onChange={update("title")}
              placeholder="For example: Prepare for GATE 2027"
              maxLength={120}
              aria-invalid={errors.title ? "true" : undefined}
              aria-describedby={errors.title ? "goal-title-error" : undefined}
              disabled={busy}
              required
            />
          </Field>

          <Field label="Examination or academic target" htmlFor="goal-exam" optional error={errors.exam_name}>
            <Input
              id="goal-exam"
              value={values.exam_name}
              onChange={update("exam_name")}
              placeholder="For example: GATE, CAT, semester exams"
              maxLength={120}
              aria-invalid={errors.exam_name ? "true" : undefined}
              disabled={busy}
            />
          </Field>

          <Field label="Priority" htmlFor="goal-priority">
            <Select
              id="goal-priority"
              value={values.priority}
              onChange={update("priority")}
              disabled={busy}
            >
              {PRIORITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Description" htmlFor="goal-description" optional className="sm:col-span-2" error={errors.description}>
            <Textarea
              id="goal-description"
              rows={2}
              value={values.description}
              onChange={update("description")}
              placeholder="What do you want to finish, and why?"
              disabled={busy}
            />
          </Field>
        </div>

        <div className="rounded-xl border border-line bg-panel-2/40 p-4">
          <h3 className="text-sm font-semibold text-ink">Deadline</h3>
          <div className="mt-3 grid gap-4 sm:grid-cols-3">
            <Field label="Start date" htmlFor="goal-start" error={errors.start_date}>
              <Input
                id="goal-start"
                type="date"
                value={values.start_date}
                onChange={update("start_date")}
                aria-invalid={errors.start_date ? "true" : undefined}
                aria-describedby={errors.start_date ? "goal-start-error" : undefined}
                disabled={busy}
              />
            </Field>

            <Field label="Duration" htmlFor="goal-duration-type" error={errors.duration_type}>
              <Select
                id="goal-duration-type"
                value={values.duration_type}
                onChange={changeDurationType}
                disabled={busy}
              >
                {DURATION_TYPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </Select>
            </Field>

            {needsAmount(values.duration_type) ? (
              <Field label="Length" htmlFor="goal-duration-amount" error={errors.duration_amount}>
                <Input
                  id="goal-duration-amount"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  step="1"
                  value={values.duration_amount}
                  onChange={update("duration_amount")}
                  aria-invalid={errors.duration_amount ? "true" : undefined}
                  aria-describedby={
                    errors.duration_amount ? "goal-duration-amount-error" : "goal-duration-amount-hint"
                  }
                  disabled={busy}
                />
              </Field>
            ) : values.duration_type === "custom" ? (
              <Field label="End date" htmlFor="goal-deadline" error={errors.deadline}>
                <Input
                  id="goal-deadline"
                  type="date"
                  value={values.deadline}
                  onChange={update("deadline")}
                  aria-invalid={errors.deadline ? "true" : undefined}
                  aria-describedby={errors.deadline ? "goal-deadline-error" : undefined}
                  disabled={busy}
                />
              </Field>
            ) : (
              <div className="hidden sm:block" aria-hidden="true" />
            )}
          </div>
          {needsAmount(values.duration_type) && !errors.duration_amount ? (
            <p id="goal-duration-amount-hint" className="mt-1.5 text-xs text-ink-faint">
              {DURATION_HINTS[values.duration_type]}
            </p>
          ) : null}
          <p className="mt-3 rounded-lg border border-accent/20 bg-accent/[0.05] px-3 py-2 text-xs leading-relaxed text-cyan-50">
            {deadlinePreview}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Target completion percentage"
            htmlFor="goal-target"
            error={errors.target_completion_percentage}
            hint="The progress you are aiming for, from 1 to 100."
          >
            <Input
              id="goal-target"
              type="number"
              inputMode="numeric"
              min="1"
              max="100"
              step="1"
              value={values.target_completion_percentage}
              onChange={update("target_completion_percentage")}
              aria-invalid={errors.target_completion_percentage ? "true" : undefined}
              aria-describedby={
                errors.target_completion_percentage ? "goal-target-error" : "goal-target-hint"
              }
              disabled={busy}
            />
          </Field>

          <Field label="Preparation level" htmlFor="goal-prep" optional>
            <Select
              id="goal-prep"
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

          <Field
            label="Daily study hours for this goal"
            htmlFor="goal-hours"
            optional
            error={errors.daily_study_hours}
            hint="Used by later study planning. Leave empty to use your profile value."
          >
            <Input
              id="goal-hours"
              type="number"
              inputMode="decimal"
              min="0.5"
              max="16"
              step="0.5"
              value={values.daily_study_hours}
              onChange={update("daily_study_hours")}
              aria-invalid={errors.daily_study_hours ? "true" : undefined}
              aria-describedby={errors.daily_study_hours ? "goal-hours-error" : "goal-hours-hint"}
              disabled={busy}
              placeholder="3"
            />
          </Field>
        </div>

        <fieldset>
          <legend className="text-sm font-medium text-ink">Weekly study days for this goal</legend>
          <p className="mt-0.5 text-xs text-ink-faint">Pick the days you plan to study for this goal.</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {WEEK_DAYS.map((day) => {
              const checked = values.weekly_study_days.includes(day.value);
              return (
                <label key={day.value} className="cursor-pointer">
                  <input
                    type="checkbox"
                    name="goal_weekly_study_days"
                    value={day.value}
                    checked={checked}
                    onChange={() => toggleDay(day.value)}
                    disabled={busy}
                    className="peer sr-only"
                  />
                  <span
                    className={cn(
                      "flex h-9 min-w-12 items-center justify-center rounded-lg border px-3 text-xs font-medium transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas",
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

        {mode === "create" ? (
          <fieldset className="rounded-xl border border-line bg-panel-2/40 p-4">
            <legend className="px-1 text-sm font-medium text-ink">Subjects (optional)</legend>
            <p className="text-xs text-ink-faint">
              Pick subjects to add to this goal now. You can add, rename or remove subjects and
              topics on the goal page.
            </p>
            {defaultSubjects.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {dedupeNames(defaultSubjects).map((name) => {
                  const selected = selectedSubjects.some(
                    (item) => item.toLowerCase() === name.toLowerCase(),
                  );
                  return (
                    <button
                      key={name}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => toggleSubject(name)}
                      disabled={busy}
                      className={cn(
                        "rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50",
                        selected
                          ? "border-accent/50 bg-accent/10 text-accent"
                          : "border-line bg-panel/80 text-ink-muted hover:border-line-strong hover:text-ink",
                      )}
                    >
                      {name}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <div className="mt-3">
              <label htmlFor="goal-custom-subjects" className="text-xs font-medium text-ink-muted">
                Add other subjects
              </label>
              <Input
                id="goal-custom-subjects"
                className="mt-1"
                value={values.customSubjects}
                onChange={update("customSubjects")}
                placeholder="Separate with commas, for example: Mathematics, Physics"
                disabled={busy}
              />
              <p className="mt-1 text-xs text-ink-faint">
                Separate subjects with commas. Empty or repeated names are ignored.
              </p>
            </div>
          </fieldset>
        ) : (
          <p className="text-xs text-ink-faint">
            Subjects and topics are managed on the goal page.
          </p>
        )}
      </form>
    </Modal>
  );
}
