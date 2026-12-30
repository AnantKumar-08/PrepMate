"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, CalendarDays, Pause, Pencil, Play, Plus, RotateCcw, Sparkles, Target, Trash2 } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Button, { buttonClass } from "@/components/ui/button";
import Badge from "@/components/ui/badge";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import Progress from "@/components/ui/progress";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import GoalFormModal from "@/components/goals/goal-form-modal";
import AiGoalModal from "@/components/plans/ai-goal-modal";
import { useToast } from "@/components/ui/toast";
import { deleteGoal, setGoalStatus } from "@/app/actions/goals";
import { GOAL_PRIORITY_LABELS, GOAL_STATUS_LABELS } from "@/lib/validation/goals";
import { PRIORITY_BADGE } from "@/lib/planner/constants";
import { progressBasisText } from "@/lib/progress";
import { formatDisplayDate, timelineStatusText } from "@/lib/goals/duration";
import { cn } from "@/lib/utils";

const TABS = [
  { value: "active", label: "Active" },
  { value: "paused", label: "Paused" },
  { value: "archived", label: "Archived" },
  { value: "all", label: "All" },
];

const STATUS_BADGE = { active: "success", paused: "warning", archived: "neutral" };

function statusAction(goal) {
  if (goal.status === "active") return { action: "pause", label: "Pause", icon: Pause };
  if (goal.status === "paused") return { action: "resume", label: "Resume", icon: Play };
  return { action: "restore", label: "Restore", icon: RotateCcw };
}

export default function GoalsView({
  goals,
  status,
  today,
  defaultSubjects,
  approvedSyllabuses = [],
  defaultLevel = "",
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [formState, setFormState] = useState(null);
  const [aiGoalOpen, setAiGoalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [pending, startTransition] = useTransition();

  const counts = {
    active: goals.filter((goal) => goal.status === "active").length,
    paused: goals.filter((goal) => goal.status === "paused").length,
    archived: goals.filter((goal) => goal.status === "archived").length,
    all: goals.length,
  };
  const visible = status === "all" ? goals : goals.filter((goal) => goal.status === status);

  function runStatus(goal) {
    if (pending) return;
    const { action } = statusAction(goal);
    setBusyId(goal.id);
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
      } finally {
        setBusyId(null);
      }
    });
  }

  function runArchive(goal) {
    if (pending) return;
    const action = goal.status === "archived" ? "restore" : "archive";
    setBusyId(goal.id);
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
      } finally {
        setBusyId(null);
      }
    });
  }

  function confirmDelete() {
    if (!deleteTarget || pending) return;
    startTransition(async () => {
      try {
        const result = await deleteGoal({ id: deleteTarget.id });
        if (!result?.ok) {
          toast.error("Could not delete the goal", result?.message || "Try again.");
          return;
        }
        toast.success(result.message || "Goal deleted.");
        setDeleteTarget(null);
        router.refresh();
      } catch {
        toast.error("Could not delete the goal", "Try again in a moment.");
      }
    });
  }

  function handleSaved(result, mode) {
    if (mode === "create" && result?.goalId) {
      router.push(`/goals/${result.goalId}`);
      return;
    }
    router.refresh();
  }

  return (
    <div>
      <PageHeader
        eyebrow="Plan"
        title="My Goals"
        description="Create academic goals, set flexible deadlines and track progress from real tasks and topics."
        actions={
          <>
            <Button variant="secondary" onClick={() => setAiGoalOpen(true)}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              Plan with AI
            </Button>
            <Button onClick={() => setFormState({ mode: "create" })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New goal
            </Button>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap gap-1.5" role="navigation" aria-label="Goal status">
        {TABS.map((tab) => {
          const active = tab.value === status;
          return (
            <Link
              key={tab.value}
              href={tab.value === "active" ? "/goals" : `/goals?status=${tab.value}`}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                active
                  ? "border-accent/40 bg-accent/10 text-accent"
                  : "border-line bg-panel/60 text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              {tab.label}
              <span className="text-xs opacity-70">{counts[tab.value]}</span>
            </Link>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={Target}
          title={goals.length === 0 ? "No goals yet" : `No ${status === "all" ? "" : status} goals`}
          description={
            goals.length === 0
              ? "Start with one goal. Give it a name, a start date and either a deadline or no fixed deadline. Then add subjects and topics."
              : "Choose another tab to see your other goals."
          }
        >
          {goals.length === 0 ? (
            <>
              <Button onClick={() => setFormState({ mode: "create" })}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create your first goal
              </Button>
              <Button variant="secondary" onClick={() => setAiGoalOpen(true)}>
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                Plan with AI
              </Button>
            </>
          ) : (
            <Link href="/goals?status=all" className={buttonClass({ variant: "secondary" })}>
              Show all goals
            </Link>
          )}
        </EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {visible.map((goal) => {
            const next = statusAction(goal);
            const NextIcon = next.icon;
            const busy = pending && busyId === goal.id;
            return (
              <Card key={goal.id} className="flex flex-col">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/goals/${goal.id}`}
                        className="text-base font-semibold tracking-tight text-ink hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                      >
                        {goal.title}
                      </Link>
                      {goal.exam_name ? (
                        <p className="mt-0.5 text-xs text-ink-muted">{goal.exam_name}</p>
                      ) : null}
                    </div>
                    <Badge variant={STATUS_BADGE[goal.status] ?? "neutral"}>
                      {GOAL_STATUS_LABELS[goal.status] ?? goal.status}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col gap-4">
                  {goal.description ? (
                    <p className="line-clamp-2 text-sm leading-relaxed text-ink-muted">
                      {goal.description}
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <Badge variant={PRIORITY_BADGE[goal.priority] ?? "neutral"}>
                      {GOAL_PRIORITY_LABELS[goal.priority] ?? goal.priority} priority
                    </Badge>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                      {goal.timeline?.hasDeadline
                        ? `Deadline ${formatDisplayDate(goal.timeline.deadline, "d MMM yyyy")}`
                        : "No fixed deadline"}
                    </span>
                    {goal.timeline?.isOverdue ? (
                      <Badge variant="danger">{timelineStatusText(goal.timeline)}</Badge>
                    ) : (
                      <span>{timelineStatusText(goal.timeline)}</span>
                    )}
                  </div>

                  <div>
                    <div className="mb-1.5 flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium uppercase tracking-[0.12em] text-ink-faint">
                        Progress
                      </span>
                      <span className="text-sm font-semibold text-ink">
                        {goal.progress.percentage}%
                      </span>
                    </div>
                    <Progress value={goal.progress.percentage} label={`${goal.title} progress`} />
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                      {progressBasisText(goal.progress)}
                    </p>
                  </div>
                </CardContent>

                <CardFooter className="justify-between gap-2">
                  <Link
                    href={`/goals/${goal.id}`}
                    className={buttonClass({ variant: "secondary", size: "sm" })}
                  >
                    Open
                  </Link>
                  <div className="flex flex-wrap items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setFormState({ mode: "edit", goal })}
                      disabled={busy}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                      Edit
                    </Button>
                    {goal.status !== "archived" ? (
                      <Button variant="ghost" size="sm" onClick={() => runStatus(goal)} disabled={busy}>
                        <NextIcon className="h-3.5 w-3.5" aria-hidden="true" />
                        {next.label}
                      </Button>
                    ) : null}
                    <Button variant="ghost" size="sm" onClick={() => runArchive(goal)} disabled={busy}>
                      {goal.status === "archived" ? (
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {goal.status === "archived" ? "Restore" : "Archive"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-bad hover:bg-bad/10 hover:text-rose-300"
                      onClick={() => setDeleteTarget(goal)}
                      disabled={busy}
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Delete
                    </Button>
                  </div>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {formState ? (
        <GoalFormModal
          open
          onClose={() => setFormState(null)}
          mode={formState.mode}
          goal={formState.goal ?? null}
          defaultSubjects={defaultSubjects}
          today={today}
          onSaved={(result) => handleSaved(result, formState.mode)}
        />
      ) : null}

      {aiGoalOpen ? (
        <AiGoalModal
          open
          onClose={() => setAiGoalOpen(false)}
          syllabuses={approvedSyllabuses}
          today={today}
          defaultLevel={defaultLevel}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (pending ? null : setDeleteTarget(null))}
        onConfirm={confirmDelete}
        loading={pending}
        title={deleteTarget ? `Delete "${deleteTarget.title}"?` : "Delete goal?"}
        description="This removes the goal, its subjects and topics, and all tasks for this goal. This cannot be undone."
        confirmLabel="Delete goal"
      />
    </div>
  );
}
