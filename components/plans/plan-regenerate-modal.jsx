"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Checkbox from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { formatDisplayDate } from "@/lib/goals/duration";

/**
 * Regenerate one unlocked day, or the whole draft proposal.
 *
 * - Day mode replaces the items of that day with new AI items.
 * - Full mode creates a new draft proposal with the same settings and keeps
 *   locked days unchanged.
 * Both dialogs require a consent checkbox before anything is sent to the AI
 * provider. Planner tasks are never touched here.
 */
export default function PlanRegenerateModal({
  open = true,
  onClose,
  mode = "day",
  proposal,
  day = null,
  topics = [],
  includedTopicIds = [],
  ai,
  today,
  onDayRegenerated,
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const parameters = proposal?.parameters ?? {};
  const dayMode = mode === "day";
  const startPassed = !dayMode && Boolean(parameters.start_date) && parameters.start_date < today;

  async function handleSubmit() {
    if (loading || !consent || !ai.configured || startPassed) return;
    setError("");
    setLoading(true);
    try {
      if (dayMode) {
        const response = await fetch("/api/plan/regenerate-day", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            generation_id: proposal.id,
            day_id: day.id,
            consent: true,
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.ok) {
          setError(data.message || "Could not regenerate this day. Try again.");
          return;
        }
        for (const warning of data.warnings ?? []) {
          toast.info("Note from the AI", warning, { duration: 8000 });
        }
        toast.success(
          "Day regenerated",
          data.overloaded
            ? "The new day is above your daily capacity. Edit the minutes before you approve."
            : "Check the new items. Nothing is saved to your planner yet.",
        );
        onDayRegenerated?.(data.day);
        onClose?.();
        return;
      }

      const goalTopicIds = new Set(topics.map((topic) => topic.id));
      const sourceIds =
        Array.isArray(includedTopicIds) && includedTopicIds.length > 0
          ? includedTopicIds
          : Array.isArray(parameters.included_topic_ids)
            ? parameters.included_topic_ids
            : [];
      const included = sourceIds.filter((id) => goalTopicIds.has(id));

      const response = await fetch("/api/plan/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal_id: proposal.goal_id,
          start_date: parameters.start_date,
          target_deadline: parameters.target_deadline ?? null,
          daily_study_hours: Number(parameters.daily_study_hours) || 2,
          weekly_study_days:
            Array.isArray(parameters.weekly_study_days) && parameters.weekly_study_days.length > 0
              ? parameters.weekly_study_days
              : [1, 2, 3, 4, 5, 6],
          holidays: Array.isArray(parameters.holidays) ? parameters.holidays : [],
          preparation_level: parameters.preparation_level ?? "beginner",
          intensity: parameters.intensity ?? "balanced",
          include_revision: parameters.include_revision !== false,
          include_mock: parameters.include_mock !== false,
          included_topic_ids: included,
          replace_generation_id: proposal.id,
          consent: true,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) {
        setError(data.message || "Could not regenerate the plan. Try again.");
        return;
      }
      for (const warning of data.warnings ?? []) {
        toast.info("Note from the AI", warning, { duration: 8000 });
      }
      toast.success(
        "New proposal ready",
        data.lockedDaysPreserved > 0
          ? `${data.lockedDaysPreserved} locked ${data.lockedDaysPreserved === 1 ? "day was" : "days were"} kept. Review the new draft before you approve it.`
          : "Review the new draft before you approve it. Nothing is saved to your planner yet.",
      );
      onClose?.();
      router.push(`/planner/plan/${data.generationId}`);
      router.refresh();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      title={dayMode ? "Regenerate this day with AI?" : "Regenerate the whole plan with AI?"}
      description={
        dayMode
          ? "One day gets fresh AI items. Your other days stay as they are."
          : "A new draft proposal is made with the same settings and your locked days."
      }
      className="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            loading={loading}
            disabled={!consent || loading || !ai.configured || startPassed}
          >
            {loading ? "Working…" : dayMode ? "Regenerate day" : "Regenerate plan"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error ? (
          <div
            role="alert"
            className="rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-sm leading-relaxed text-rose-200"
          >
            {error}
          </div>
        ) : null}

        {!ai.configured ? (
          <div
            role="note"
            className="rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-3 text-xs leading-relaxed text-amber-100"
          >
            <p className="font-medium">AI provider is not configured</p>
            <p className="mt-1">{ai.message}</p>
          </div>
        ) : null}

        {dayMode ? (
          <p className="text-sm leading-relaxed text-ink">
            PrepTrack will ask {ai.providerLabel} ({ai.model}) for a new set of items for{" "}
            <strong>{formatDisplayDate(day.plan_date, "EEE, d MMM yyyy")}</strong>. The current
            items on this day are replaced. Other days, locked days and your planner tasks are not
            changed.
          </p>
        ) : (
          <p className="text-sm leading-relaxed text-ink">
            PrepTrack will ask {ai.providerLabel} ({ai.model}) for a fresh proposal with the same
            settings. Locked days stay exactly as they are. Other days are replaced in a new draft.
            Your planner tasks, completed tasks and locked tasks are not touched until you approve
            the new plan.
          </p>
        )}

        {startPassed ? (
          <p className="rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-3 text-xs leading-relaxed text-amber-100">
            This proposal was built with a start date that has already passed. Discard it and build
            a new plan from the goal page so the dates are current.
          </p>
        ) : null}

        {ai.configured && !startPassed ? (
          <>
            <label className="flex items-start gap-2.5 text-sm leading-relaxed text-ink">
              <Checkbox
                className="mt-0.5"
                checked={consent}
                onChange={(event) => setConsent(event.target.checked)}
                disabled={loading}
              />
              <span>
                I agree that PrepTrack may send these topics and settings to {ai.providerLabel} for
                this regeneration.
              </span>
            </label>
            <p className="text-xs leading-relaxed text-ink-faint">
              AI usage is billed by your provider and is not free. Generating can take up to a
              minute.
            </p>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
