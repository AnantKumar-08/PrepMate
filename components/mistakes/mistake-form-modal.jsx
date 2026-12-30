"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { createMistake, updateMistake } from "@/app/actions/mistakes";
import { mistakeCreateSchema, mistakeUpdateSchema } from "@/lib/validation/mistakes";
import { fieldErrors } from "@/lib/validation/helpers";
import { MISTAKE_CATEGORIES } from "@/lib/mistakes/constants";

function buildInitial(mistake) {
  return {
    question: mistake?.question ?? "",
    mistake_category: mistake?.mistake_category ?? "concept",
    subject_id: mistake?.subject_id ?? "",
    topic_id: mistake?.topic_id ?? "",
    source: mistake?.source ?? "",
    correct_explanation: mistake?.correct_explanation ?? "",
  };
}

/** Record or edit one mistake. Subject and topic are optional. */
export default function MistakeFormModal({
  open,
  onClose,
  onSaved,
  mistake = null,
  topics = [],
  subjects = [],
}) {
  const { toast } = useToast();
  const formId = useId();
  const mode = mistake ? "edit" : "create";
  const [values, setValues] = useState(() => buildInitial(mistake));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  const topicOptions = values.subject_id
    ? topics.filter((topic) => topic.subject_id === values.subject_id)
    : topics;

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

  function changeSubject(event) {
    const nextSubject = event.target.value;
    setValues((prev) => ({ ...prev, subject_id: nextSubject, topic_id: "" }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next.subject_id;
      delete next.topic_id;
      return next;
    });
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const payload = {
      question: values.question,
      mistake_category: values.mistake_category,
      subject_id: values.subject_id || "",
      topic_id: values.topic_id || "",
      source: values.source,
      correct_explanation: values.correct_explanation,
    };

    const parsed =
      mode === "edit"
        ? mistakeUpdateSchema.safeParse({ id: mistake.id, ...payload })
        : mistakeCreateSchema.safeParse(payload);

    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError(parsed.error.issues[0]?.message || "Check the highlighted fields.");
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result =
          mode === "edit" ? await updateMistake(parsed.data) : await createMistake(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not save mistake.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(result.message || (mode === "edit" ? "Mistake updated." : "Mistake recorded."));
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not save mistake.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title={mode === "edit" ? "Edit mistake" : "Record a mistake"}
      description={
        mode === "edit"
          ? "Update the question, category, explanation or source."
          : "Record a question you got wrong so you can revisit it during revision."
      }
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {pending ? "Saving…" : mode === "edit" ? "Save changes" : "Save mistake"}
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

        <Field label="Question" htmlFor="mistake-question" error={errors.question}>
          <Input
            id="mistake-question"
            value={values.question}
            onChange={update("question")}
            placeholder="For example: Why does the graph shift to the right?"
            maxLength={300}
            aria-invalid={errors.question ? "true" : undefined}
            aria-describedby={errors.question ? "mistake-question-error" : undefined}
            disabled={pending}
            required
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="mistake-category" error={errors.mistake_category}>
            <Select
              id="mistake-category"
              value={values.mistake_category}
              onChange={update("mistake_category")}
              aria-invalid={errors.mistake_category ? "true" : undefined}
              aria-describedby={errors.mistake_category ? "mistake-category-error" : undefined}
              disabled={pending}
            >
              {MISTAKE_CATEGORIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Source" htmlFor="mistake-source" optional error={errors.source}>
            <Input
              id="mistake-source"
              value={values.source}
              onChange={update("source")}
              placeholder="For example: Mock test 3, question 12"
              maxLength={200}
              disabled={pending}
            />
          </Field>

          <Field label="Subject" htmlFor="mistake-subject" optional error={errors.subject_id}>
            <Select
              id="mistake-subject"
              value={values.subject_id}
              onChange={changeSubject}
              aria-invalid={errors.subject_id ? "true" : undefined}
              aria-describedby={errors.subject_id ? "mistake-subject-error" : undefined}
              disabled={pending}
            >
              <option value="">No subject</option>
              {subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Topic" htmlFor="mistake-topic" optional error={errors.topic_id}>
            <Select
              id="mistake-topic"
              value={values.topic_id}
              onChange={update("topic_id")}
              aria-invalid={errors.topic_id ? "true" : undefined}
              aria-describedby={errors.topic_id ? "mistake-topic-error" : undefined}
              disabled={pending}
            >
              <option value="">No topic</option>
              {topicOptions.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.name}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <Field
          label="Correct explanation"
          htmlFor="mistake-explanation"
          optional
          error={errors.correct_explanation}
        >
          <Textarea
            id="mistake-explanation"
            rows={4}
            value={values.correct_explanation}
            onChange={update("correct_explanation")}
            placeholder="What is the correct answer or concept? Why did the mistake happen?"
            disabled={pending}
          />
        </Field>

        <p className="text-xs leading-relaxed text-ink-faint">
          Mistakes feed into the revision center so you can revisit weak topics before the next
          test.
        </p>
      </form>
    </Modal>
  );
}
