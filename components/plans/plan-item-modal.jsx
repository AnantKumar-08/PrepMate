"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { addPlanItem, updatePlanItem } from "@/app/actions/plans";
import { PRIORITIES, TASK_TYPES, formatMinutes } from "@/lib/planner/constants";
import { formatDisplayDate } from "@/lib/goals/duration";

const TOPIC_REQUIRED = ["learn", "practice", "revise"];

function defaultMinutes(type) {
  if (type === "mock") return "60";
  if (type === "buffer") return "15";
  if (type === "revise") return "30";
  if (type === "other") return "30";
  return "45";
}

function defaultPriority(type) {
  if (type === "mock") return "high";
  if (type === "buffer") return "low";
  return "medium";
}

/**
 * Add a new item to a plan day, or edit/move an existing item. Rendered only
 * while open so it starts from fresh values each time.
 */
export default function PlanItemModal({
  open = true,
  onClose,
  mode = "add",
  generationId,
  item = null,
  day = null,
  days = [],
  topics = [],
  initialType = "learn",
  initialTitle = "",
  focusDay = false,
}) {
  const { toast } = useToast();
  const formId = useId();
  const editing = mode === "edit" && Boolean(item);
  const startType = item?.task_type ?? initialType;

  const [dayId, setDayId] = useState(item?.plan_day_id ?? day?.id ?? "");
  const [taskType, setTaskType] = useState(startType);
  const [topicId, setTopicId] = useState(() => {
    if (item) return item.topic_id ?? "";
    if (TOPIC_REQUIRED.includes(startType)) return topics[0]?.id ?? "";
    return "";
  });
  const [title, setTitle] = useState(item?.task_title ?? initialTitle ?? "");
  const [minutes, setMinutes] = useState(
    item ? String(item.estimated_minutes) : defaultMinutes(startType),
  );
  const [priority, setPriority] = useState(item?.priority ?? defaultPriority(startType));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  const unlockedDays = days.filter((entry) => !entry.is_locked);
  const loadByDay = new Map(
    days.map((entry) => [
      entry.id,
      entry.items.reduce((sum, entryItem) => sum + (Number(entryItem.estimated_minutes) || 0), 0),
    ]),
  );
  const topicMissing = Boolean(topicId) && !topics.some((topic) => topic.id === topicId);

  function clearError(key) {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");
    setErrors({});

    const common = {
      day_id: dayId,
      topic_id: topicId || null,
      title,
      task_type: taskType,
      estimated_minutes: minutes === "" ? NaN : Number(minutes),
      priority,
    };

    startTransition(async () => {
      try {
        const result = editing
          ? await updatePlanItem({ id: item.id, ...common })
          : await addPlanItem({ generation_id: generationId, ...common });
        if (!result?.ok) {
          setFormError(result?.message || "Could not save the item. Try again.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(result.message || "Item saved.");
        onSaved?.(result.item);
        onClose?.();
      } catch {
        setFormError("Could not save the item. Try again in a moment.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title={editing ? "Edit plan item" : "Add plan item"}
      description={
        editing
          ? "Change the details, or pick another day to move this item."
          : "Add a session, break, revision or mock test to this day."
      }
      className="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {pending ? "Saving…" : editing ? "Save changes" : "Add item"}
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

        <Field label="Day" htmlFor="plan-item-day" error={errors.day_id}>
          <Select
            id="plan-item-day"
            data-autofocus={focusDay ? "" : undefined}
            value={dayId}
            onChange={(event) => {
              setDayId(event.target.value);
              clearError("day_id");
            }}
            disabled={pending || unlockedDays.length === 0}
            aria-invalid={errors.day_id ? "true" : undefined}
          >
            {unlockedDays.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {formatDisplayDate(entry.plan_date, "EEE, d MMM")} ·{" "}
                {formatMinutes(loadByDay.get(entry.id) ?? 0)} planned
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Task title" htmlFor="plan-item-title" error={errors.title}>
          <Input
            id="plan-item-title"
            data-autofocus={!focusDay ? "" : undefined}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              clearError("title");
            }}
            placeholder="For example: Practice: Integration by parts"
            maxLength={160}
            disabled={pending}
            aria-invalid={errors.title ? "true" : undefined}
          />
        </Field>

        <Field
          label="Topic"
          htmlFor="plan-item-topic"
          error={errors.topic_id}
          hint="Needed for learn, practice and revision sessions. Optional for mock tests, breaks and other items."
        >
          <Select
            id="plan-item-topic"
            value={topicId}
            onChange={(event) => {
              setTopicId(event.target.value);
              clearError("topic_id");
            }}
            disabled={pending}
            aria-invalid={errors.topic_id ? "true" : undefined}
          >
            <option value="">No topic</option>
            {topicMissing ? (
              <option value={topicId}>Current topic (no longer in this plan)</option>
            ) : null}
            {topics.map((topic) => (
              <option key={topic.id} value={topic.id}>
                {topic.subject_name ? `${topic.subject_name} · ` : ""}
                {topic.name}
              </option>
            ))}
          </Select>
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Type" htmlFor="plan-item-type" error={errors.task_type}>
            <Select
              id="plan-item-type"
              value={taskType}
              onChange={(event) => {
                const nextType = event.target.value;
                setTaskType(nextType);
                clearError("task_type");
                if (TOPIC_REQUIRED.includes(nextType) && !topicId && topics[0]) {
                  setTopicId(topics[0].id);
                }
              }}
              disabled={pending}
            >
              {TASK_TYPES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Minutes" htmlFor="plan-item-minutes" error={errors.estimated_minutes}>
            <Input
              id="plan-item-minutes"
              type="number"
              inputMode="numeric"
              min="5"
              max="1440"
              step="5"
              value={minutes}
              onChange={(event) => {
                setMinutes(event.target.value);
                clearError("estimated_minutes");
              }}
              disabled={pending}
              aria-invalid={errors.estimated_minutes ? "true" : undefined}
            />
          </Field>

          <Field label="Priority" htmlFor="plan-item-priority" error={errors.priority}>
            <Select
              id="plan-item-priority"
              value={priority}
              onChange={(event) => {
                setPriority(event.target.value);
                clearError("priority");
              }}
              disabled={pending}
            >
              {PRIORITIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
