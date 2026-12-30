"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { createTopic, updateTopic } from "@/app/actions/subjects";
import { topicCreateSchema, topicUpdateSchema } from "@/lib/validation/subjects";
import { fieldErrors } from "@/lib/validation/helpers";

const DIFFICULTY_OPTIONS = [
  { value: "", label: "Not set" },
  { value: "1", label: "1 - Very easy" },
  { value: "2", label: "2 - Easy" },
  { value: "3", label: "3 - Medium" },
  { value: "4", label: "4 - Hard" },
  { value: "5", label: "5 - Very hard" },
];

const IMPORTANCE_OPTIONS = [
  { value: "", label: "Not set" },
  { value: "1", label: "1 - Low" },
  { value: "2", label: "2 - Below average" },
  { value: "3", label: "3 - Average" },
  { value: "4", label: "4 - High" },
  { value: "5", label: "5 - Very high" },
];

function clearKey(setErrors, key) {
  setErrors((prev) => {
    if (!prev[key]) return prev;
    const next = { ...prev };
    delete next[key];
    return next;
  });
}

export default function TopicFormModal({
  open,
  onClose,
  mode = "create",
  goalId,
  subject,
  topic = null,
  onSaved,
}) {
  const { toast } = useToast();
  const formId = useId();
  const [values, setValues] = useState({
    name: topic?.name ?? "",
    chapter_name: topic?.chapter_name ?? "",
    description: topic?.description ?? "",
    difficulty: topic?.difficulty != null ? String(topic.difficulty) : "",
    importance: topic?.importance != null ? String(topic.importance) : "",
    estimated_hours: topic?.estimated_hours != null ? String(topic.estimated_hours) : "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  function update(field) {
    return (event) => {
      const { value } = event.target;
      setValues((prev) => ({ ...prev, [field]: value }));
      clearKey(setErrors, field);
    };
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const payload = {
      name: values.name,
      chapter_name: values.chapter_name,
      description: values.description,
      difficulty: values.difficulty === "" ? null : Number(values.difficulty),
      importance: values.importance === "" ? null : Number(values.importance),
      estimated_hours: values.estimated_hours.trim() === "" ? null : Number(values.estimated_hours),
    };
    const parsed =
      mode === "create"
        ? topicCreateSchema.safeParse({ goal_id: goalId, subject_id: subject.id, ...payload })
        : topicUpdateSchema.safeParse({ id: topic.id, ...payload });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result =
          mode === "create" ? await createTopic(parsed.data) : await updateTopic(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not save the topic. Try again.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(result.message || "Topic saved.");
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not save the topic. Try again.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title={mode === "create" ? "Add topic" : "Edit topic"}
      description={`Subject: ${subject?.name ?? ""}`}
      className="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {pending ? "Saving…" : mode === "create" ? "Add topic" : "Save changes"}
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

        <Field label="Topic name" htmlFor="topic-name" error={errors.name}>
          <Input
            id="topic-name"
            data-autofocus
            value={values.name}
            onChange={update("name")}
            placeholder="For example: Percentages"
            maxLength={160}
            aria-invalid={errors.name ? "true" : undefined}
            aria-describedby={errors.name ? "topic-name-error" : undefined}
            disabled={pending}
            required
          />
        </Field>

        <Field
          label="Chapter or unit"
          htmlFor="topic-chapter"
          optional
          error={errors.chapter_name}
          hint="Groups topics in the planner, for example: Arithmetic."
        >
          <Input
            id="topic-chapter"
            value={values.chapter_name}
            onChange={update("chapter_name")}
            placeholder="For example: Arithmetic"
            maxLength={120}
            aria-invalid={errors.chapter_name ? "true" : undefined}
            aria-describedby={errors.chapter_name ? "topic-chapter-error" : "topic-chapter-hint"}
            disabled={pending}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Difficulty" htmlFor="topic-difficulty" optional>
            <Select
              id="topic-difficulty"
              value={values.difficulty}
              onChange={update("difficulty")}
              disabled={pending}
            >
              {DIFFICULTY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Importance" htmlFor="topic-importance" optional>
            <Select
              id="topic-importance"
              value={values.importance}
              onChange={update("importance")}
              disabled={pending}
            >
              {IMPORTANCE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Estimated hours"
            htmlFor="topic-hours"
            optional
            error={errors.estimated_hours}
          >
            <Input
              id="topic-hours"
              type="number"
              inputMode="decimal"
              min="0.25"
              max="999.99"
              step="0.25"
              value={values.estimated_hours}
              onChange={update("estimated_hours")}
              placeholder="4"
              aria-invalid={errors.estimated_hours ? "true" : undefined}
              aria-describedby={errors.estimated_hours ? "topic-hours-error" : undefined}
              disabled={pending}
            />
          </Field>
        </div>

        <Field label="Notes" htmlFor="topic-description" optional error={errors.description}>
          <Textarea
            id="topic-description"
            rows={3}
            value={values.description}
            onChange={update("description")}
            placeholder="What does this topic include?"
            disabled={pending}
          />
        </Field>
      </form>
    </Modal>
  );
}
