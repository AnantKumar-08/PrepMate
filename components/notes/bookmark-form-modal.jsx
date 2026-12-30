"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { createBookmark, updateBookmark } from "@/app/actions/notes";
import { bookmarkCreateSchema, bookmarkUpdateSchema } from "@/lib/validation/notes";
import { fieldErrors } from "@/lib/validation/helpers";
import { parseTags } from "@/components/notes/note-form-modal";

function buildInitial(bookmark) {
  return {
    title: bookmark?.title ?? "",
    url: bookmark?.url ?? "",
    description: bookmark?.description ?? "",
    goal_id: bookmark?.goal_id ?? "",
    subject_id: bookmark?.subject_id ?? "",
    topic_id: bookmark?.topic_id ?? "",
    tags: Array.isArray(bookmark?.tags) ? bookmark.tags.join(", ") : "",
  };
}

/** Save or edit one bookmark, linked to an optional goal, subject and topic. */
export default function BookmarkFormModal({
  open,
  onClose,
  onSaved,
  bookmark = null,
  goals = [],
  subjects = [],
  topics = [],
}) {
  const { toast } = useToast();
  const formId = useId();
  const mode = bookmark ? "edit" : "create";
  const [values, setValues] = useState(() => buildInitial(bookmark));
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
      url: values.url,
      description: values.description,
      goal_id: values.goal_id || "",
      subject_id: values.subject_id || "",
      topic_id: values.topic_id || "",
      tags: parseTags(values.tags),
    };

    const parsed =
      mode === "edit"
        ? bookmarkUpdateSchema.safeParse({ id: bookmark.id, ...payload })
        : bookmarkCreateSchema.safeParse(payload);

    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError(parsed.error.issues[0]?.message || "Check the highlighted fields.");
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result =
          mode === "edit"
            ? await updateBookmark(parsed.data)
            : await createBookmark(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not save bookmark.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(
          result.message || (mode === "edit" ? "Bookmark updated." : "Bookmark saved."),
        );
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not save bookmark.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title={mode === "edit" ? "Edit bookmark" : "New bookmark"}
      description={
        mode === "edit"
          ? "Update the link, description, tags or links."
          : "Save a link you want to come back to."
      }
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {pending ? "Saving…" : mode === "edit" ? "Save changes" : "Save bookmark"}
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

        <Field label="Title" htmlFor="bookmark-title" error={errors.title}>
          <Input
            id="bookmark-title"
            value={values.title}
            onChange={update("title")}
            placeholder="For example: Percentage shortcuts video"
            maxLength={200}
            aria-invalid={errors.title ? "true" : undefined}
            aria-describedby={errors.title ? "bookmark-title-error" : undefined}
            disabled={pending}
            required
          />
        </Field>

        <Field label="Link" htmlFor="bookmark-url" error={errors.url}>
          <Input
            id="bookmark-url"
            type="url"
            value={values.url}
            onChange={update("url")}
            placeholder="https://example.com/resource"
            maxLength={2000}
            aria-invalid={errors.url ? "true" : undefined}
            aria-describedby={errors.url ? "bookmark-url-error" : undefined}
            disabled={pending}
            required
          />
        </Field>

        <Field label="Description" htmlFor="bookmark-description" optional error={errors.description}>
          <Textarea
            id="bookmark-description"
            rows={3}
            value={values.description}
            onChange={update("description")}
            placeholder="Why is this link useful?"
            disabled={pending}
          />
        </Field>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Goal" htmlFor="bookmark-goal" optional error={errors.goal_id}>
            <Select
              id="bookmark-goal"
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

          <Field label="Subject" htmlFor="bookmark-subject" optional error={errors.subject_id}>
            <Select
              id="bookmark-subject"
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

          <Field label="Topic" htmlFor="bookmark-topic" optional error={errors.topic_id}>
            <Select
              id="bookmark-topic"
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
          htmlFor="bookmark-tags"
          optional
          error={errors.tags}
          hint="Separate tags with commas. For example: videos, practice."
        >
          <Input
            id="bookmark-tags"
            value={values.tags}
            onChange={update("tags")}
            placeholder="videos, practice"
            disabled={pending}
          />
        </Field>
      </form>
    </Modal>
  );
}
