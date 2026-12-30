"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Badge from "@/components/ui/badge";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { saveMastery } from "@/app/actions/mastery";
import { masterySchema } from "@/lib/validation/mastery";
import { fieldErrors } from "@/lib/validation/helpers";
import { computeMasteryLevel, masteryReasonText } from "@/lib/mastery/mastery";
import {
  MASTERY_BADGE,
  MASTERY_LABELS,
  SELF_ASSESSMENT_OPTIONS,
} from "@/lib/mastery/constants";

function dateSlice(value) {
  return typeof value === "string" && value.length >= 10 ? value.slice(0, 10) : "";
}

function buildInitial(mastery) {
  return {
    attempted_questions: String(mastery?.attempted_questions ?? 0),
    correct_answers: String(mastery?.correct_answers ?? 0),
    incorrect_answers: String(mastery?.incorrect_answers ?? 0),
    self_assessment: mastery?.self_assessment != null ? String(mastery.self_assessment) : "",
    last_studied_at: dateSlice(mastery?.last_studied_at),
    last_revised_at: dateSlice(mastery?.last_revised_at),
    notes: mastery?.notes ?? "",
  };
}

/**
 * Edit the mastery record of one topic: practice counts, self-assessment,
 * last studied / revised dates and personal notes. The level updates live
 * from the same rules the server uses.
 */
export default function MasteryModal({ open, onClose, topic, onSaved }) {
  const { toast } = useToast();
  const formId = useId();
  const [values, setValues] = useState(() => buildInitial(topic?.mastery));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  const preview = computeMasteryLevel({
    attempted_questions: Number(values.attempted_questions) || 0,
    correct_answers: Number(values.correct_answers) || 0,
    incorrect_answers: Number(values.incorrect_answers) || 0,
    self_assessment: values.self_assessment === "" ? null : Number(values.self_assessment),
  });

  function update(field) {
    return (event) => {
      const { value } = event.target;
      setValues((prev) => ({ ...prev, [field]: value }));
      setErrors((prev) => {
        if (!prev[field]) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    };
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const payload = {
      topic_id: topic.id,
      attempted_questions:
        values.attempted_questions === "" ? NaN : Number(values.attempted_questions),
      correct_answers: values.correct_answers === "" ? NaN : Number(values.correct_answers),
      incorrect_answers:
        values.incorrect_answers === "" ? NaN : Number(values.incorrect_answers),
      self_assessment:
        values.self_assessment === "" ? null : Number(values.self_assessment),
      last_studied_at: values.last_studied_at || null,
      last_revised_at: values.last_revised_at || null,
      notes: values.notes,
    };

    const parsed = masterySchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result = await saveMastery(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not save topic mastery. Try again.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(result.message || "Topic mastery saved.");
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not save topic mastery. Try again.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title="Update topic mastery"
      description={
        topic
          ? `${topic.name}${topic.chapter_name ? ` · ${topic.chapter_name}` : ""}. Add practice data, your own rating, or both.`
          : "Add practice data, your own rating, or both."
      }
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {pending ? "Saving…" : "Save mastery"}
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

        <div className="rounded-xl border border-line bg-panel-2/40 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium uppercase tracking-wide text-ink-faint">
              Current level
            </span>
            <Badge variant={MASTERY_BADGE[preview.level] ?? "neutral"}>
              {MASTERY_LABELS[preview.level]}
            </Badge>
          </div>
          <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
            {masteryReasonText(preview)} Accuracy needs at least 5 attempted questions to count.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            label="Attempted questions"
            htmlFor="mastery-attempted"
            error={errors.attempted_questions}
          >
            <Input
              id="mastery-attempted"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={values.attempted_questions}
              onChange={update("attempted_questions")}
              aria-invalid={errors.attempted_questions ? "true" : undefined}
              aria-describedby={
                errors.attempted_questions ? "mastery-attempted-error" : undefined
              }
              disabled={pending}
            />
          </Field>

          <Field label="Correct answers" htmlFor="mastery-correct" error={errors.correct_answers}>
            <Input
              id="mastery-correct"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={values.correct_answers}
              onChange={update("correct_answers")}
              aria-invalid={errors.correct_answers ? "true" : undefined}
              aria-describedby={errors.correct_answers ? "mastery-correct-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field
            label="Incorrect answers"
            htmlFor="mastery-incorrect"
            error={errors.incorrect_answers}
          >
            <Input
              id="mastery-incorrect"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={values.incorrect_answers}
              onChange={update("incorrect_answers")}
              aria-invalid={errors.incorrect_answers ? "true" : undefined}
              aria-describedby={errors.incorrect_answers ? "mastery-incorrect-error" : undefined}
              disabled={pending}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Self-assessment"
            htmlFor="mastery-self"
            error={errors.self_assessment}
            hint="Your own rating of how well you understand this topic."
          >
            <Select
              id="mastery-self"
              value={values.self_assessment}
              onChange={update("self_assessment")}
              aria-describedby="mastery-self-hint"
              disabled={pending}
            >
              <option value="">Not rated</option>
              {SELF_ASSESSMENT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Last studied" htmlFor="mastery-studied" optional error={errors.last_studied_at}>
            <Input
              id="mastery-studied"
              type="date"
              value={values.last_studied_at}
              onChange={update("last_studied_at")}
              disabled={pending}
            />
          </Field>

          <Field label="Last revised" htmlFor="mastery-revised" optional error={errors.last_revised_at}>
            <Input
              id="mastery-revised"
              type="date"
              value={values.last_revised_at}
              onChange={update("last_revised_at")}
              disabled={pending}
            />
          </Field>
        </div>

        <Field label="Personal notes" htmlFor="mastery-notes" optional error={errors.notes}>
          <Textarea
            id="mastery-notes"
            rows={2}
            value={values.notes}
            onChange={update("notes")}
            placeholder="What is still hard in this topic?"
            disabled={pending}
          />
        </Field>
      </form>
    </Modal>
  );
}
