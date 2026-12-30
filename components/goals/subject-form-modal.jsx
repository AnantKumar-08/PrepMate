"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { createSubject, updateSubject } from "@/app/actions/subjects";
import { SUBJECT_COLORS, subjectCreateSchema, subjectUpdateSchema } from "@/lib/validation/subjects";
import { fieldErrors } from "@/lib/validation/helpers";
import { cn } from "@/lib/utils";

function clearKey(setErrors, key) {
  setErrors((prev) => {
    if (!prev[key]) return prev;
    const next = { ...prev };
    delete next[key];
    return next;
  });
}

export default function SubjectFormModal({
  open,
  onClose,
  mode = "create",
  subject = null,
  goalId,
  onSaved,
}) {
  const { toast } = useToast();
  const formId = useId();
  const [values, setValues] = useState({
    name: subject?.name ?? "",
    color: subject?.color ?? "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const payload = { name: values.name, color: values.color };
    const parsed =
      mode === "create"
        ? subjectCreateSchema.safeParse({ goal_id: goalId, ...payload })
        : subjectUpdateSchema.safeParse({ id: subject.id, ...payload });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result =
          mode === "create" ? await createSubject(parsed.data) : await updateSubject(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not save the subject. Try again.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success(result.message || "Subject saved.");
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not save the subject. Try again.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title={mode === "create" ? "Add subject" : "Edit subject"}
      description={
        mode === "create"
          ? "Subjects group topics inside this goal."
          : "Rename the subject or change its color."
      }
      className="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={formId} loading={pending}>
            {pending ? "Saving…" : mode === "create" ? "Add subject" : "Save changes"}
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

        <Field label="Subject name" htmlFor="subject-name" error={errors.name}>
          <Input
            id="subject-name"
            data-autofocus
            value={values.name}
            onChange={(event) => {
              setValues((prev) => ({ ...prev, name: event.target.value }));
              clearKey(setErrors, "name");
            }}
            placeholder="For example: Mathematics"
            maxLength={80}
            aria-invalid={errors.name ? "true" : undefined}
            aria-describedby={errors.name ? "subject-name-error" : undefined}
            disabled={pending}
            required
          />
        </Field>

        <fieldset>
          <legend className="text-sm font-medium text-ink">Color</legend>
          <p className="mt-0.5 text-xs text-ink-faint">
            Shown as a small dot next to the subject name.
          </p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {SUBJECT_COLORS.map((color) => {
              const selected = values.color === color.value;
              return (
                <button
                  key={color.label}
                  type="button"
                  onClick={() => setValues((prev) => ({ ...prev, color: color.value }))}
                  aria-label={color.label}
                  aria-pressed={selected}
                  title={color.label}
                  disabled={pending}
                  className={cn(
                    "flex h-8 items-center gap-1.5 rounded-lg border px-2.5 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50",
                    selected
                      ? "border-accent/60 bg-accent/10 text-ink"
                      : "border-line bg-panel/60 text-ink-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: color.value || "var(--color-ink-faint)" }}
                    aria-hidden="true"
                  />
                  {color.label}
                </button>
              );
            })}
          </div>
        </fieldset>
      </form>
    </Modal>
  );
}
