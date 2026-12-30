"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Checkbox from "@/components/ui/checkbox";
import { formatDisplayDate } from "@/lib/goals/duration";
import { formatMinutes } from "@/lib/planner/constants";

/**
 * Final confirmation before a proposal becomes real study tasks.
 *
 * - Explains exactly what will be added.
 * - Asks how to treat earlier plan tasks (replace or keep); completed and
 *   locked tasks are always kept.
 * - Offers to move the goal deadline when the plan uses a different target.
 * - Lists included topics that have no learning or practice session.
 */
export default function PlanApprovalModal({
  open = true,
  onClose,
  onConfirm,
  loading = false,
  error = "",
  goal,
  totals,
  targetDeadline = null,
  taskCounts,
}) {
  const deadlineDiffers =
    Boolean(targetDeadline) && targetDeadline !== (goal?.deadline ?? null);
  const laterThanCurrent = !goal?.deadline || targetDeadline > goal.deadline;

  const [replaceChoice, setReplaceChoice] = useState(
    taskCounts.replaceable > 0 ? "replace" : "keep",
  );
  const [updateDeadline, setUpdateDeadline] = useState(
    deadlineDiffers ? laterThanCurrent : false,
  );

  const unscheduledNames = totals.unscheduledNames ?? [];
  const keptCompleted = taskCounts.completed;
  const keptLocked = taskCounts.locked;

  function confirm() {
    if (loading) return;
    onConfirm?.({
      replace_existing: taskCounts.replaceable > 0 && replaceChoice === "replace",
      update_goal_deadline: deadlineDiffers && updateDeadline,
    });
  }

  return (
    <Modal
      open={open}
      onClose={loading ? () => {} : onClose}
      title="Approve and save this plan?"
      description="Check the details. Tasks are added to your planner only after you confirm."
      className="max-w-xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button onClick={confirm} loading={loading}>
            {loading ? "Saving…" : "Approve and save plan"}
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

        <p className="text-sm leading-relaxed text-ink">
          Add{" "}
          <strong>
            {totals.itemCount} {totals.itemCount === 1 ? "task" : "tasks"}
          </strong>{" "}
          across {totals.dayCount} {totals.dayCount === 1 ? "day" : "days"}
          {totals.firstDate
            ? ` (${formatDisplayDate(totals.firstDate, "d MMM")} to ${formatDisplayDate(
                totals.lastDate,
                "d MMM yyyy",
              )})`
            : ""}{" "}
          to <strong>{goal.title}</strong>. Planned time: {formatMinutes(totals.totalMinutes)}.
        </p>

        {taskCounts.replaceable > 0 ? (
          <fieldset className="space-y-3 rounded-xl border border-line bg-panel-2/40 p-4">
            <legend className="px-1 text-sm font-medium text-ink">
              Earlier plan tasks in this goal
            </legend>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink">
              <input
                type="radio"
                name="plan_replace_choice"
                className="mt-1 h-4 w-4 accent-cyan-400"
                checked={replaceChoice === "replace"}
                onChange={() => setReplaceChoice("replace")}
                disabled={loading}
              />
              <span>
                <span className="font-medium">Replace earlier plan tasks</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                  {taskCounts.replaceable} pending{" "}
                  {taskCounts.replaceable === 1 ? "task" : "tasks"} from earlier plans will be
                  removed. Completed tasks ({keptCompleted}) and locked tasks ({keptLocked}) are
                  always kept.
                </span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2.5 text-sm leading-relaxed text-ink">
              <input
                type="radio"
                name="plan_replace_choice"
                className="mt-1 h-4 w-4 accent-cyan-400"
                checked={replaceChoice === "keep"}
                onChange={() => setReplaceChoice("keep")}
                disabled={loading}
              />
              <span>
                <span className="font-medium">Keep earlier plan tasks and add these too</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                  Both sets stay in your planner.
                </span>
              </span>
            </label>
          </fieldset>
        ) : keptCompleted + keptLocked > 0 ? (
          <p className="rounded-lg border border-line bg-panel-2/30 px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
            Completed tasks ({keptCompleted}) and locked tasks ({keptLocked}) from earlier plans stay
            in your planner.
          </p>
        ) : null}

        {deadlineDiffers ? (
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-line bg-panel-2/40 p-4 text-sm leading-relaxed text-ink">
            <Checkbox
              className="mt-0.5"
              checked={updateDeadline}
              onChange={(event) => setUpdateDeadline(event.target.checked)}
              disabled={loading}
            />
            <span>
              Also change the goal deadline from{" "}
              {goal.deadline ? formatDisplayDate(goal.deadline, "d MMM yyyy") : "no deadline"} to{" "}
              {formatDisplayDate(targetDeadline, "d MMM yyyy")}.
              <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                This plan was built for that target date. Leave this unticked to keep the goal
                deadline as it is.
              </span>
            </span>
          </label>
        ) : null}

        {unscheduledNames.length > 0 ? (
          <div className="rounded-lg border border-warn/30 bg-warn/[0.06] px-3.5 py-3 text-xs leading-relaxed text-amber-100">
            <p className="flex items-center gap-1.5 font-medium text-warn">
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              {unscheduledNames.length} included{" "}
              {unscheduledNames.length === 1 ? "topic has" : "topics have"} no learning or practice
              session in this plan:
            </p>
            <p className="mt-1">{unscheduledNames.join(", ")}.</p>
            <p className="mt-1">You can still approve, or close this dialog and add sessions first.</p>
          </div>
        ) : null}

        <p className="text-xs leading-relaxed text-ink-faint">
          You can edit, move or delete these tasks later in the Daily Planner. Other tasks in this
          goal are not changed.{" "}
          <Link href={`/goals/${goal.id}`} className="text-accent underline-offset-4 hover:underline">
            Open the goal
          </Link>{" "}
          after saving to see its progress.
        </p>
      </div>
    </Modal>
  );
}
