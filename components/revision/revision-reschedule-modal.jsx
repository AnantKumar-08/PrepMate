"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { rescheduleRevision } from "@/app/actions/revision";
import { revisionRescheduleSchema } from "@/lib/validation/revision";
import { fieldErrors } from "@/lib/validation/helpers";

export default function RescheduleModal({
  open,
  onClose,
  onSaved,
  revision = null,
  today,
}) {
  const { toast } = useToast();
  const id = useId();
  const [payload, setPayload] = useState({
    id: revision?.id ?? "",
    scheduled_date: revision?.scheduled_date
      ? String(revision.scheduled_date).slice(0, 10)
      : "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const parsed = revisionRescheduleSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError(parsed.error.issues[0]?.message || "Check the highlighted fields.");
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result = await rescheduleRevision(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not reschedule revision.");
          return;
        }
        toast.success(result.message || "Revision rescheduled.");
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not reschedule revision.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title="Reschedule revision"
      description={
        revision?.topic_name
          ? `Move the revision for ${revision.topic_name} to another date.`
          : "Move this revision to another date."
      }
      className="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={id} loading={pending}>
            {pending ? "Rescheduling…" : "Reschedule"}
          </Button>
        </>
      }
    >
      <form id={id} onSubmit={onSubmit} noValidate className="space-y-4">
        {formError ? (
          <div role="alert" className="rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-sm leading-relaxed text-rose-200">
            {formError}
          </div>
        ) : null}

        <Field label="New date" htmlFor="reschedule-date" error={errors.scheduled_date}>
          <Input
            id="reschedule-date"
            type="date"
            value={payload.scheduled_date}
            onChange={(event) => {
              const value = event.target.value;
              setPayload((prev) => ({ ...prev, scheduled_date: value }));
              setErrors((prev) => {
                if (!prev.scheduled_date) return prev;
                const next = { ...prev };
                delete next.scheduled_date;
                return next;
              });
            }}
            min={today ? String(today).slice(0, 10) : undefined}
            aria-invalid={errors.scheduled_date ? "true" : undefined}
            aria-describedby={errors.scheduled_date ? "reschedule-date-error" : undefined}
            disabled={pending}
            required
          />
        </Field>

        <p className="text-xs leading-relaxed text-ink-faint">
          Completed revisions cannot be moved. Add a new revision for a completed topic instead.
        </p>
      </form>
    </Modal>
  );
}
