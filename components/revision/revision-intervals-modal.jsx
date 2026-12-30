"use client";

import { useId, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { saveRevisionIntervals } from "@/app/actions/revision";
import { revisionIntervalsSchema } from "@/lib/validation/revision";
import { fieldErrors } from "@/lib/validation/helpers";
import {
  DEFAULT_REVISION_INTERVALS,
  INTERVAL_PRESETS,
  MAX_REVISION_INTERVALS,
  normalizeIntervals,
} from "@/lib/revision/constants";

function nextSuggestion(values) {
  const used = new Set(values.map(Number).filter((n) => Number.isInteger(n)));
  for (const preset of INTERVAL_PRESETS) {
    if (!used.has(preset)) return String(preset);
  }
  const max = Math.max(0, ...used);
  const candidate = Math.min(365, max + 7);
  return used.has(candidate) ? "" : String(candidate);
}

export default function IntervalsModal({
  open,
  onClose,
  onSaved,
  profile,
}) {
  const { toast } = useToast();
  const id = useId();
  const [values, setValues] = useState(() =>
    normalizeIntervals(profile?.revision_intervals ?? DEFAULT_REVISION_INTERVALS).map(String),
  );
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  function updateValue(index, value) {
    setValues((prev) => prev.map((item, i) => (i === index ? value : item)));
    setErrors({});
  }

  function removeValue(index) {
    if (values.length <= 1) return;
    setValues((prev) => prev.filter((_, i) => i !== index));
    setErrors({});
  }

  function addValue() {
    if (values.length >= MAX_REVISION_INTERVALS) return;
    const suggestion = nextSuggestion(values);
    if (!suggestion) return;
    setValues((prev) => [...prev, suggestion]);
    setErrors({});
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");

    const parsed = revisionIntervalsSchema.safeParse({
      intervals: values.map((value) => (value === "" ? NaN : Number(value))),
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError(parsed.error.issues[0]?.message || "Check the interval list.");
      return;
    }
    setErrors({});

    startTransition(async () => {
      try {
        const result = await saveRevisionIntervals(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not save intervals.");
          return;
        }
        toast.success(result.message || "Revision intervals saved.");
        onSaved?.();
        onClose?.();
      } catch {
        setFormError("Could not save intervals.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title="Revision intervals"
      description="Set the gap, in days, between revisions. These intervals build the schedule when you tick Schedule all intervals."
      className="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" form={id} loading={pending}>
            {pending ? "Saving…" : "Save intervals"}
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

        <div>
          <p className="mb-2 text-sm font-semibold text-ink">Interval days</p>
          <div className="flex flex-wrap gap-2">
            {values.map((value, index) => (
              <div
                key={index}
                className="flex items-center gap-1 rounded-lg border border-line bg-panel/60 px-2 py-1.5"
              >
                <label htmlFor={`interval-${index}`} className="sr-only">
                  Interval {index + 1} in days
                </label>
                <input
                  id={`interval-${index}`}
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max="365"
                  step="1"
                  value={value}
                  onChange={(event) => updateValue(index, event.target.value)}
                  disabled={pending}
                  className="w-16 rounded-md border-0 bg-transparent px-1 text-center text-sm text-ink focus:ring-2 focus:ring-accent/60"
                />
                <span className="text-xs text-ink-faint">days</span>
                <button
                  type="button"
                  onClick={() => removeValue(index)}
                  disabled={pending || values.length <= 1}
                  aria-label={`Remove interval ${index + 1}`}
                  title="Remove interval"
                  className="rounded-md p-1 text-ink-faint transition-colors hover:bg-panel-2 hover:text-bad focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-40"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>

          {values.length < MAX_REVISION_INTERVALS ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={addValue}
              disabled={pending}
              className="mt-2"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add interval
            </Button>
          ) : null}

          {errors.intervals ? (
            <p role="alert" className="mt-2 text-xs text-bad">{errors.intervals}</p>
          ) : null}

          <p className="mt-2 text-xs leading-relaxed text-ink-faint">
            Use 1 to 365 days per interval. Keep up to {MAX_REVISION_INTERVALS} intervals. Each
            gap must be different.
          </p>
        </div>
      </form>
    </Modal>
  );
}
