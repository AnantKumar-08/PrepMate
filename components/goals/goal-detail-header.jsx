"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Archive, FileText, Pause, Pencil, Play, RotateCcw, Trash2 } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Button, { buttonClass } from "@/components/ui/button";
import Badge from "@/components/ui/badge";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import GoalFormModal from "@/components/goals/goal-form-modal";
import { useToast } from "@/components/ui/toast";
import { deleteGoal, setGoalStatus } from "@/app/actions/goals";
import { GOAL_PRIORITY_LABELS, GOAL_STATUS_LABELS } from "@/lib/validation/goals";
import { PRIORITY_BADGE } from "@/lib/planner/constants";

const STATUS_BADGE = { active: "success", paused: "warning", archived: "neutral" };

const PREPARATION_LABELS = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};

export default function GoalDetailHeader({ goal, today, syllabus = null }) {
  const router = useRouter();
  const { toast } = useToast();
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  function changeStatus(action) {
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await setGoalStatus({ id: goal.id, action });
        if (!result?.ok) {
          toast.error("Could not update the goal", result?.message || "Try again.");
          return;
        }
        toast.success(result.message || "Goal updated.");
        router.refresh();
      } catch {
        toast.error("Could not update the goal", "Try again in a moment.");
      }
    });
  }

  function confirmDelete() {
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await deleteGoal({ id: goal.id });
        if (!result?.ok) {
          toast.error("Could not delete the goal", result?.message || "Try again.");
          return;
        }
        toast.success(result.message || "Goal deleted.");
        router.push("/goals");
        router.refresh();
      } catch {
        toast.error("Could not delete the goal", "Try again in a moment.");
      }
    });
  }

  return (
    <div>
      <Link
        href="/goals"
        className={buttonClass({ variant: "ghost", size: "sm", className: "mb-4 -ml-2" })}
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to goals
      </Link>

      <PageHeader
        eyebrow={goal.exam_name || "Academic goal"}
        title={goal.title}
        description={goal.description || undefined}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setEditOpen(true)} disabled={pending}>
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              Edit
            </Button>
            {goal.status === "active" ? (
              <Button variant="secondary" size="sm" onClick={() => changeStatus("pause")} disabled={pending}>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                Pause
              </Button>
            ) : null}
            {goal.status === "paused" ? (
              <Button variant="secondary" size="sm" onClick={() => changeStatus("resume")} disabled={pending}>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                Resume
              </Button>
            ) : null}
            {goal.status === "archived" ? (
              <Button variant="secondary" size="sm" onClick={() => changeStatus("restore")} disabled={pending}>
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                Restore
              </Button>
            ) : (
              <Button variant="secondary" size="sm" onClick={() => changeStatus("archive")} disabled={pending}>
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                Archive
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              className="text-bad hover:bg-bad/10 hover:text-rose-300"
              onClick={() => setDeleteOpen(true)}
              disabled={pending}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </Button>
          </>
        }
      />

      <div className="-mt-3 mb-6 flex flex-wrap items-center gap-2">
        <Badge variant={STATUS_BADGE[goal.status] ?? "neutral"}>
          {GOAL_STATUS_LABELS[goal.status] ?? goal.status}
        </Badge>
        <Badge variant={PRIORITY_BADGE[goal.priority] ?? "neutral"}>
          {GOAL_PRIORITY_LABELS[goal.priority] ?? goal.priority} priority
        </Badge>
        <Badge variant="outline">
          Target completion {goal.target_completion_percentage ?? 100}%
        </Badge>
        {goal.preparation_level && PREPARATION_LABELS[goal.preparation_level] ? (
          <Badge variant="outline">{PREPARATION_LABELS[goal.preparation_level]} level</Badge>
        ) : null}
        {syllabus ? (
          <Link
            href={`/syllabus/${syllabus.id}`}
            title={`Open syllabus: ${syllabus.title}`}
            className="inline-flex max-w-full items-center gap-1 rounded-md border border-line bg-transparent px-2 py-0.5 text-[11px] font-medium tracking-wide text-ink-muted transition-colors hover:border-accent/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <FileText className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">Syllabus: {syllabus.title}</span>
          </Link>
        ) : null}
      </div>

      {editOpen ? (
        <GoalFormModal
          open
          onClose={() => setEditOpen(false)}
          mode="edit"
          goal={goal}
          today={today}
          onSaved={() => router.refresh()}
        />
      ) : null}

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => (pending ? null : setDeleteOpen(false))}
        onConfirm={confirmDelete}
        loading={pending}
        title={`Delete "${goal.title}"?`}
        description="This removes the goal, its subjects and topics, and all tasks for this goal. This cannot be undone."
        confirmLabel="Delete goal"
      />
    </div>
  );
}
