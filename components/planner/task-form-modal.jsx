"use client";

import { useId, useState, useTransition } from "react";
import { addDays } from "date-fns";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { createTask, updateTask } from "@/app/actions/tasks";
import { taskCreateSchema, taskUpdateSchema } from "@/lib/validation/tasks";
import { fieldErrors } from "@/lib/validation/helpers";
import { PRIORITIES, TASK_TYPES } from "@/lib/planner/constants";
import {
  MAX_RECURRENCE_DAYS,
  REPEAT_OPTIONS,
  repeatChoiceFromRule,
  repeatLabel,
} from "@/lib/planner/recurrence";
import { parseDateOnly, toDateString } from "@/lib/goals/duration";

function clearKey(setErrors, key) {
  setErrors((prev) => {
    if (!prev[key]) return prev;
    const next = { ...prev };
    delete next[key];
    return next;
  });
}

function defaultRepeatUntil(dateStr) {
  const date = parseDateOnly(dateStr);
  return date ? toDateString(addDays(date, 30)) : "";
}

function buildInitial(task, defaultDate) {
  const isChild = Boolean(task?.recurrence_parent_id);
  return {
    title: task?.title ?? "",
    description: task?.description ?? "",
    notes: task?.notes ?? "",
    goal_id: task?.goal_id ?? "",
    subject_id: task?.subject_id ?? "",
    topic_id: task?.topic_id ?? "",
    scheduled_date: task?.scheduled_date ?? defaultDate,
    estimated_minutes: String(task?.estimated_minutes ?? 60),
    actual_minutes: task?.actual_minutes != null ? String(task.actual_minutes) : "",
    priority: task?.priority ?? "medium",
    task_type: task?.task_type ?? "learn",
    repeat: isChild ? "none" : repeatChoiceFromRule(task?.recurrence_rule),
    repeat_until: !isChild && task?.recurrence_until ? task.recurrence_until : "",
  };
}

/**
 * Create or edit one study task. Rendered only while open so the form starts
 * from fresh values each time.
 */
export default function TaskFormModal({
  open,
  onClose,
  task = null,
  defaultDate,
  today,
  goals = [],
  subjects = [],
  topics = [],
  onSaved,
}) {
  const { toast } = useToast();
  const formId = useId();
  const mode = task ? "edit" : "create";
  const isChild = Boolean(task?.recurrence_parent_id);
  const isRecurringParent = Boolean(task?.recurrence_rule) && !isChild;
  const [values, setValues] = useState(() => buildInitial(task, defaultDate));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  const goalOptions = goals.filter(
    (goal) => goal.status !== "archived" || goal.id === task?.goal_id,
  );
  const subjectOptions = values.goal_id
    ? subjects.filter((subject) => subject.goal_id === values.goal_id)
    : [];
  const topicOptions = values.subject_id
    ? topics.filter((topic) => topic.subject_id === values.subject_id)
    : [];

  const startDate = parseDateOnly(values.scheduled_date);
  const maxRepeatUntil = startDate
    ? toDateString(addDays(startDate, MAX_RECURRENCE_DAYS))
    : undefined;

  function update(field) {
    return (event) => {
      const { value } = event.target;
      setValues((prev) => ({ ...prev, [field]: value }));
      clearKey(setErrors, field);
    };
  }

  function changeDate(event) {
    const nextDate = event.target.value;
    setValues((prev) => {
      const next = { ...prev, scheduled_date: nextDate };
      if (
        prev.repeat !== "none" &&
        prev.repeat_until &&
        parseDateOnly(nextDate) &&
        prev.repeat_until < nextDate
      ) {
        next.repeat_until = defaultRepeatUntil(nextDate);
      }
      return next;
    });
    clearKey(setErrors, "scheduled_date");
    clearKey(setErrors, "repeat_until");
  }

  function changeRepeat(event) {
    const nextRepeat = event.target.value;
    setValues((prev) => {
      const next = { ...prev, repeat: nextRepeat };
      if (nextRepeat !== "none") {
        const start = parseDateOnly(prev.scheduled_date);
        const current = parseDateOnly(prev.repeat_until);
        if (!current || (start && prev.repeat_until < prev.scheduled_date)) {
          next.repeat_until = defaultRepeatUntil(prev.scheduled_date);
        }
      } else {
        next.repeat_until = "";
      }
      return next;
    });
    clearKey(setErrors, "repeat");
    clearKey(setErrors, "repeat_until");
  }

  function changeGoal(event) {
    const nextGoal = event.target.value;
    setValues((prev) => ({
      ...prev,
      goal_id: nextGoal,
      subject_id: "",
      topic_id: "",
    }));
    clearKey(setErrors, "goal_id");
    clearKey(setErrors, "subject_id");
    clearKey(setErrors, "topic_id");
  }

  function changeSubject(event) {
    const nextSubject = event.target.value;
    setValues((prev) => ({ ...prev, subject_id: nextSubject, topic_id: "" }));
    clearKey(setErrors, "subject_id");
    clearKey(setErrors, "topic_id");
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const payload = {
      title: values.title,
      description: values.description,
      notes: values.notes,
      goal_id: values.goal_id || "",
      subject_id: values.goal_id && values.subject_id ? values.subject_id : "",
      topic_id: values.goal_id && values.subject_id && values.topic_id ? values.topic_id : "",
      scheduled_date: values.scheduled_date,
      estimated_minutes: values.estimated_minutes === "" ? NaN : Number(values.estimated_minutes),
      actual_minutes: values.actual_minutes === "" ? null : Number(values.actual_minutes),
      priority: values.priority,
      task_type: values.task_type,
      repeat: isChild ? "none" : values.repeat,
      repeat_until: isChild || values.repeat === "none" ? null : values.repeat_until || null,
    };

    const parsed =
      mode === "edit"
        ? taskUpdateSchema.safeParse({ ...payload, id: task.id })
        : taskCreateSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result =
          mode === "edit" ? await updateTask(parsed.data) : await createTask(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not save the task. Try again.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(result.message || "Task saved.");
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not save the task. Try again.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title={mode === "edit" ? "Edit task" : "New task"}
      description={
        mode === "edit"
          ? "Change the task details, date, duration or repeat settings."
          : "Add one study task to a date. Link it to a goal, subject and topic when you can."
      }
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {pending ? "Saving…" : mode === "edit" ? "Save changes" : "Create task"}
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

        <Field label="Task title" htmlFor="task-title" error={errors.title}>
          <Input
            id="task-title"
            data-autofocus
            value={values.title}
            onChange={update("title")}
            placeholder="For example: Practice 20 percentage problems"
            maxLength={160}
            aria-invalid={errors.title ? "true" : undefined}
            aria-describedby={errors.title ? "task-title-error" : undefined}
            disabled={pending}
            required
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Goal" htmlFor="task-goal" error={errors.goal_id}>
            <Select
              id="task-goal"
              value={values.goal_id}
              onChange={changeGoal}
              aria-invalid={errors.goal_id ? "true" : undefined}
              aria-describedby={errors.goal_id ? "task-goal-error" : undefined}
              disabled={pending}
            >
              <option value="">No goal (general task)</option>
              {goalOptions.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                  {goal.status === "paused" ? " (paused)" : ""}
                  {goal.status === "archived" ? " (archived)" : ""}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Subject" htmlFor="task-subject" optional error={errors.subject_id}>
            <Select
              id="task-subject"
              value={values.subject_id}
              onChange={changeSubject}
              aria-invalid={errors.subject_id ? "true" : undefined}
              aria-describedby={errors.subject_id ? "task-subject-error" : undefined}
              disabled={pending || !values.goal_id}
            >
              <option value="">{values.goal_id ? "No subject" : "Pick a goal first"}</option>
              {subjectOptions.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Topic"
            htmlFor="task-topic"
            optional
            error={errors.topic_id}
            hint="The chapter comes from the selected topic."
            className="sm:col-span-2"
          >
            <Select
              id="task-topic"
              value={values.topic_id}
              onChange={update("topic_id")}
              aria-invalid={errors.topic_id ? "true" : undefined}
              aria-describedby={errors.topic_id ? "task-topic-error" : "task-topic-hint"}
              disabled={pending || !values.subject_id}
            >
              <option value="">{values.subject_id ? "No topic" : "Pick a subject first"}</option>
              {topicOptions.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.chapter_name ? `${topic.chapter_name} / ${topic.name}` : topic.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Date" htmlFor="task-date" error={errors.scheduled_date}>
            <Input
              id="task-date"
              type="date"
              value={values.scheduled_date}
              onChange={changeDate}
              aria-invalid={errors.scheduled_date ? "true" : undefined}
              aria-describedby={errors.scheduled_date ? "task-date-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field label="Estimated minutes" htmlFor="task-estimated" error={errors.estimated_minutes}>
            <Input
              id="task-estimated"
              type="number"
              inputMode="numeric"
              min="1"
              max="1440"
              step="5"
              value={values.estimated_minutes}
              onChange={update("estimated_minutes")}
              aria-invalid={errors.estimated_minutes ? "true" : undefined}
              aria-describedby={errors.estimated_minutes ? "task-estimated-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field
            label="Actual minutes spent"
            htmlFor="task-actual"
            optional
            error={errors.actual_minutes}
          >
            <Input
              id="task-actual"
              type="number"
              inputMode="numeric"
              min="0"
              max="1440"
              step="5"
              value={values.actual_minutes}
              onChange={update("actual_minutes")}
              placeholder="Not recorded"
              aria-invalid={errors.actual_minutes ? "true" : undefined}
              aria-describedby={errors.actual_minutes ? "task-actual-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field label="Priority" htmlFor="task-priority">
            <Select
              id="task-priority"
              value={values.priority}
              onChange={update("priority")}
              disabled={pending}
            >
              {PRIORITIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Task type" htmlFor="task-type">
            <Select
              id="task-type"
              value={values.task_type}
              onChange={update("task_type")}
              disabled={pending}
            >
              {TASK_TYPES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field label="Description" htmlFor="task-description" optional error={errors.description}>
          <Textarea
            id="task-description"
            rows={2}
            value={values.description}
            onChange={update("description")}
            placeholder="What exactly should you finish?"
            disabled={pending}
          />
        </Field>

        {isChild ? (
          <p className="rounded-lg border border-line bg-panel-2/50 px-3 py-2 text-xs leading-relaxed text-ink-muted">
            This task is one occurrence of a repeating task. Changes apply to this date only.
          </p>
        ) : (
          <div className="rounded-xl border border-line bg-panel-2/40 p-4">
            <h3 className="text-sm font-semibold text-ink">Repeat</h3>
            <div className="mt-3 grid gap-4 sm:grid-cols-2">
              <Field label="Repeats" htmlFor="task-repeat" error={errors.repeat}>
                <Select
                  id="task-repeat"
                  value={values.repeat}
                  onChange={changeRepeat}
                  disabled={pending}
                >
                  {REPEAT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.value === "none"
                        ? option.label
                        : repeatLabel(option.value, values.scheduled_date)}
                    </option>
                  ))}
                </Select>
              </Field>

              {values.repeat !== "none" ? (
                <Field
                  label="Repeat until"
                  htmlFor="task-repeat-until"
                  error={errors.repeat_until}
                >
                  <Input
                    id="task-repeat-until"
                    type="date"
                    value={values.repeat_until}
                    min={values.scheduled_date}
                    max={maxRepeatUntil}
                    onChange={update("repeat_until")}
                    aria-invalid={errors.repeat_until ? "true" : undefined}
                    aria-describedby={errors.repeat_until ? "task-repeat-until-error" : undefined}
                    disabled={pending}
                  />
                </Field>
              ) : (
                <div className="hidden sm:block" aria-hidden="true" />
              )}
            </div>
            {values.repeat !== "none" ? (
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                Creates one task for each matching date, up to 180 tasks. Saving a changed repeat
                removes pending repeat tasks and creates new ones. Completed tasks stay in your
                history.
              </p>
            ) : null}
            {isRecurringParent ? (
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                This is the first occurrence of a repeating task. Other occurrences keep their own
                details and can be edited one by one.
              </p>
            ) : null}
          </div>
        )}

        <Field label="Personal notes" htmlFor="task-notes" optional error={errors.notes}>
          <Textarea
            id="task-notes"
            rows={2}
            value={values.notes}
            onChange={update("notes")}
            placeholder="Anything to remember while working on this task"
            disabled={pending}
          />
        </Field>
      </form>
    </Modal>
  );
}
