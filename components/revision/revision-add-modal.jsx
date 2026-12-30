"use client";

import { useId, useState, useTransition } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { addRevision } from "@/app/actions/revision";
import { revisionAddSchema } from "@/lib/validation/revision";
import { fieldErrors } from "@/lib/validation/helpers";
import { DEFAULT_REVISION_INTERVALS, normalizeIntervals } from "@/lib/revision/constants";
import { todayString } from "@/lib/goals/duration";

export default function AddRevisionModal({
  open,
  onClose,
  onSaved,
  incompleteTopics = [],
  profileIntervals = DEFAULT_REVISION_INTERVALS,
  today,
}) {
  const { toast } = useToast();
  const id = useId();
  const [payload, setPayload] = useState({
    topic_id: "",
    start_date: today ? String(today).slice(0, 10) : todayString(),
    schedule_all: false,
    notes: "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  const intervals = normalizeIntervals(profileIntervals);
  const intervalText = intervals.join(", ");

  function setField(field) {
    return (event) => {
      const { value } = event.target;
      setPayload((prev) => ({ ...prev, [field]: value }));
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

    const parsed = revisionAddSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError(parsed.error.issues[0]?.message || "Check the highlighted fields.");
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result = await addRevision(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not add revision.");
          return;
        }
        toast.success(result.message || "Revision scheduled.");
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not schedule revision.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title="Schedule a revision"
      description="Pick a topic and a date. You can add one revision or the full spaced schedule."
      className="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={id} loading={pending}>
            {pending ? "Scheduling…" : "Schedule revision"}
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

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Topic" htmlFor="add-topic" error={errors.topic_id}>
            <Select
              id="add-topic"
              value={payload.topic_id}
              onChange={setField("topic_id")}
              aria-invalid={errors.topic_id ? "true" : undefined}
              aria-describedby={errors.topic_id ? "add-topic-error" : undefined}
              disabled={pending}
              required
            >
              <option value="">Select a topic</option>
              {incompleteTopics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="First revision date" htmlFor="add-date" error={errors.start_date}>
            <Input
              id="add-date"
              type="date"
              value={payload.start_date}
              onChange={setField("start_date")}
              aria-invalid={errors.start_date ? "true" : undefined}
              aria-describedby={errors.start_date ? "add-date-error" : undefined}
              disabled={pending}
              required
            />
          </Field>
        </div>

        <div className="flex items-start gap-2 rounded-lg border border-line bg-panel-2/40 px-3 py-2.5">
          <input
            id="add-schedule-all"
            type="checkbox"
            checked={payload.schedule_all}
            onChange={(event) => setPayload((prev) => ({ ...prev, schedule_all: event.target.checked }))}
            disabled={pending}
            className="mt-0.5 h-4 w-4 rounded border-line bg-panel-2 text-accent focus:ring-accent/60"
          />
          <label htmlFor="add-schedule-all" className="text-sm text-ink">
            Schedule all intervals
            <span className="mt-0.5 block text-xs leading-relaxed text-ink-faint">
              {payload.schedule_all
                ? `Adds one revision per saved interval (${intervalText} days), counted from the first date.`
                : "When unchecked, only the first date is added."}
            </span>
          </label>
        </div>

        <Field label="Notes" htmlFor="add-notes" optional error={errors.notes}>
          <Textarea
            id="add-notes"
            rows={2}
            value={payload.notes}
            onChange={setField("notes")}
            placeholder="What to focus on this revision?"
            disabled={pending}
          />
        </Field>
      </form>
    </Modal>
  );
}
