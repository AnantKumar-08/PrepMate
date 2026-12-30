"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { createNote, updateNote } from "@/app/actions/notes";
import { noteCreateSchema, noteUpdateSchema } from "@/lib/validation/notes";
import { fieldErrors } from "@/lib/validation/helpers";

function buildInitial(note) {
  return {
    title: note?.title ?? "",
    content: note?.content ?? "",
    goal_id: note?.goal_id ?? "",
    subject_id: note?.subject_id ?? "",
    topic_id: note?.topic_id ?? "",
    tags: Array.isArray(note?.tags) ? note.tags.join(", ") : "",
  };
}

export function parseTags(value) {
  return String(value || "")
    .split(",")
    .map((tag) => tag.trim())
    .filter(Boolean);
}

/** Write or edit one study note, linked to an optional goal, subject and topic. */
export default function NoteFormModal({
  open,
  onClose,
  onSaved,
  note = null,
  goals = [],
  subjects = [],
  topics = [],
}) {
  const { toast } = useToast();
  const formId = useId();
  const mode = note ? "edit" : "create";
  const [values, setValues] = useState(() => buildInitial(note));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  const subjectOptions = values.goal_id
    ? subjects.filter((subject) => subject.goal_id === values.goal_id)
    : subjects;
  const topicOptions = values.subject_id
    ? topics.filter((topic) => topic.subject_id === values.subject_id)
    : values.goal_id
      ? topics.filter((topic) => topic.goal_id === values.goal_id)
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

  function changeGoal(event) {
    setValues((prev) => ({
      ...prev,
      goal_id: event.target.value,
      subject_id: "",
      topic_id: "",
    }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next.goal_id;
      delete next.subject_id;
      delete next.topic_id;
      return next;
    });
  }

  function changeSubject(event) {
    setValues((prev) => ({ ...prev, subject_id: event.target.value, topic_id: "" }));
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
      title: values.title,
      content: values.content,
      goal_id: values.goal_id || "",
      subject_id: values.subject_id || "",
      topic_id: values.topic_id || "",
      tags: parseTags(values.tags),
    };

    const parsed =
      mode === "edit"
        ? noteUpdateSchema.safeParse({ id: note.id, ...payload })
        : noteCreateSchema.safeParse(payload);

    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError(parsed.error.issues[0]?.message || "Check the highlighted fields.");
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result =
          mode === "edit" ? await updateNote(parsed.data) : await createNote(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not save note.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(result.message || (mode === "edit" ? "Note updated." : "Note saved."));
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not save note.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title={mode === "edit" ? "Edit note" : "New note"}
      description={
        mode === "edit"
          ? "Update the note, tags or links."
          : "Write a study note and link it to a goal, subject or topic."
      }
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {pending ? "Saving…" : mode === "edit" ? "Save changes" : "Save note"}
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

        <Field label="Title" htmlFor="note-title" error={errors.title}>
          <Input
            id="note-title"
            value={values.title}
            onChange={update("title")}
            placeholder="For example: Percentages quick rules"
            maxLength={200}
            aria-invalid={errors.title ? "true" : undefined}
            aria-describedby={errors.title ? "note-title-error" : undefined}
            disabled={pending}
            required
          />
        </Field>

        <Field label="Note" htmlFor="note-content" optional error={errors.content}>
          <Textarea
            id="note-content"
            rows={8}
            value={values.content}
            onChange={update("content")}
            placeholder="Write the idea, formula or point you want to remember."
            disabled={pending}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Goal" htmlFor="note-goal" optional error={errors.goal_id}>
            <Select
              id="note-goal"
              value={values.goal_id}
              onChange={changeGoal}
              disabled={pending}
            >
              <option value="">No goal</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Subject" htmlFor="note-subject" optional error={errors.subject_id}>
            <Select
              id="note-subject"
              value={values.subject_id}
              onChange={changeSubject}
              disabled={pending}
            >
              <option value="">No subject</option>
              {subjectOptions.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Topic" htmlFor="note-topic" optional error={errors.topic_id}>
            <Select
              id="note-topic"
              value={values.topic_id}
              onChange={update("topic_id")}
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
          label="Tags"
          htmlFor="note-tags"
          optional
          error={errors.tags}
          hint="Separate tags with commas. For example: formulas, shortcuts."
        >
          <Input
            id="note-tags"
            value={values.tags}
            onChange={update("tags")}
            placeholder="formulas, shortcuts"
            disabled={pending}
          />
        </Field>
      </form>
    </Modal>
  );
}
