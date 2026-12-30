"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { completeRevision } from "@/app/actions/revision";
import { revisionCompleteSchema } from "@/lib/validation/revision";
import { fieldErrors } from "@/lib/validation/helpers";
import { DEFAULT_REVISION_INTERVALS, normalizeIntervals } from "@/lib/revision/constants";

export default function CompleteRevisionModal({
  open,
  onClose,
  onSaved,
  revision = null,
  profileIntervals = DEFAULT_REVISION_INTERVALS,
}) {
  const { toast } = useToast();
  const id = useId();
  const intervals = normalizeIntervals(profileIntervals);
  const [payload, setPayload] = useState({
    notes: revision?.notes ?? "",
    schedule_next: true,
    next_interval_days: intervals[0] ?? 1,
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const parsed = revisionCompleteSchema.safeParse({ ...payload, id: revision?.id });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError(parsed.error.issues[0]?.message || "Check the highlighted fields.");
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result = await completeRevision(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not complete revision.");
          return;
        }
        toast.success(result.message || "Revision completed.");
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not complete revision.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title="Complete revision"
      description={
        revision?.topic_name
          ? `Mark the revision for ${revision.topic_name} as revised.`
          : "Mark this revision as revised."
      }
      className="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={id} loading={pending}>
            {pending ? "Saving…" : "Complete revision"}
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

        <div className="flex items-start gap-2 rounded-lg border border-line bg-panel-2/40 px-3 py-2.5">
          <input
            id="complete-next"
            type="checkbox"
            checked={payload.schedule_next}
            onChange={(event) => {
              const checked = event.target.checked;
              setPayload((prev) => ({ ...prev, schedule_next: checked }));
              setErrors((prev) => {
                if (!prev.next_interval_days) return prev;
                const next = { ...prev };
                delete next.next_interval_days;
                return next;
              });
            }}
            disabled={pending}
            className="mt-0.5 h-4 w-4 rounded border-line bg-panel-2 text-accent focus:ring-accent/60"
          />
          <label htmlFor="complete-next" className="text-sm text-ink">
            Schedule the next revision
            <span className="mt-0.5 block text-xs leading-relaxed text-ink-faint">
              The next revision is placed at today plus the gap you pick.
            </span>
          </label>
        </div>

        {payload.schedule_next ? (
          <Field label="Next revision gap" htmlFor="complete-interval" error={errors.next_interval_days}>
            <Select
              id="complete-interval"
              value={payload.next_interval_days}
              onChange={(event) =>
                setPayload((prev) => ({
                  ...prev,
                  next_interval_days: Number(event.target.value),
                }))
              }
              aria-invalid={errors.next_interval_days ? "true" : undefined}
              aria-describedby={errors.next_interval_days ? "complete-interval-error" : undefined}
              disabled={pending}
            >
              {intervals.map((days) => (
                <option key={days} value={days}>
                  {days === 1 ? "1 day" : `${days} days`}
                </option>
              ))}
            </Select>
          </Field>
        ) : null}

        <Field label="Notes" htmlFor="complete-notes" optional error={errors.notes}>
          <Textarea
            id="complete-notes"
            rows={2}
            value={payload.notes}
            onChange={(event) => setPayload((prev) => ({ ...prev, notes: event.target.value }))}
            placeholder="What did you review? What is still unclear?"
            disabled={pending}
          />
        </Field>
      </form>
    </Modal>
  );
}
