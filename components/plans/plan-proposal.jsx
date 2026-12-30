"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  CheckCircle2,
  Coffee,
  Info,
  ListChecks,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Unlock,
} from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button, { buttonClass } from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import PlanItemModal from "@/components/plans/plan-item-modal";
import PlanApprovalModal from "@/components/plans/plan-approval-modal";
import PlanRegenerateModal from "@/components/plans/plan-regenerate-modal";
import {
  addPlanItem,
  approvePlan,
  deletePlanItem,
  discardPlan,
  excludePlanTopic,
  setPlanDayLock,
} from "@/app/actions/plans";
import {
  INTENSITY_LABELS,
  PREPARATION_LEVEL_LABELS,
} from "@/lib/plans/feasibility";
import { WEEK_DAYS } from "@/lib/validation/profile";
import { formatDisplayDate } from "@/lib/goals/duration";
import {
  PRIORITY_BADGE,
  PRIORITY_LABELS,
  TASK_TYPE_BADGE,
  TASK_TYPE_LABELS,
  formatMinutes,
} from "@/lib/planner/constants";
import { cn } from "@/lib/utils";

const GOAL_BADGE_CLASS =
  "inline-flex max-w-full items-center gap-1 rounded-md border border-line bg-transparent px-2 py-0.5 text-[11px] font-medium tracking-wide text-ink-muted transition-colors hover:border-accent/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60";

const WEEK_DAY_LABELS = Object.fromEntries(WEEK_DAYS.map((day) => [day.value, day.label]));

function dayTotalMinutes(day) {
  return (day.items ?? []).reduce((sum, item) => sum + (Number(item.estimated_minutes) || 0), 0);
}

function itemPath(item, topic) {
  const subject = topic?.subject_name || item.subject_name || "";
  const chapter = topic?.chapter_name || item.chapter_name || "";
  const name = topic?.name || "";
  const parts = [subject, chapter, name].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "General item";
}

function includedIdsFor(proposal, topics) {
  const ids = proposal.parameters?.included_topic_ids;
  return Array.isArray(ids) ? ids : topics.map((topic) => topic.id);
}

function StatTile({ label, value }) {
  return (
    <div>
      <dt className="text-xs text-ink-faint">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-ink">{value}</dd>
    </div>
  );
}

/**
 * Review a study-plan proposal: full preview, editing, day locks,
 * regeneration, exclusion of topics, and explicit approval.
 *
 * Every edit goes through a server action that checks ownership and that the
 * proposal is still a draft. Nothing is written to study_tasks here; only
 * approvePlan() does that after the student confirms.
 */
export default function PlanProposal({
  proposal,
  days: daysProp,
  goal,
  topics,
  taskCounts,
  ai,
  today,
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [days, setDays] = useState(() => daysProp);
  const [includedIds, setIncludedIds] = useState(() => includedIdsFor(proposal, topics));

  useEffect(() => {
    setDays(daysProp);
    setIncludedIds(includedIdsFor(proposal, topics));
  }, [daysProp, proposal, topics]);

  const [itemModal, setItemModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [excludeTarget, setExcludeTarget] = useState(null);
  const [approvalOpen, setApprovalOpen] = useState(false);
  const [approvalError, setApprovalError] = useState("");
  const [regen, setRegen] = useState(null);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [busy, setBusy] = useState("");

  const approved = proposal.status === "approved";
  const editable = proposal.status === "proposed";
  const parameters = proposal.parameters ?? {};
  const feasibility = proposal.feasibility ?? {};
  const capacityMinutes =
    Number(parameters.capacity_minutes) || Number(feasibility.capacityMinutes) || 0;

  const topicById = useMemo(() => new Map(topics.map((topic) => [topic.id, topic])), [topics]);
  const includedSet = useMemo(() => new Set(includedIds), [includedIds]);
  const includedTopics = useMemo(
    () => topics.filter((topic) => includedSet.has(topic.id)),
    [topics, includedSet],
  );
  const excludedTopics = useMemo(
    () => topics.filter((topic) => !includedSet.has(topic.id)),
    [topics, includedSet],
  );

  const allItems = useMemo(
    () =>
      days.flatMap((day) =>
        (day.items ?? []).map((item) => ({ ...item, plan_date: day.plan_date })),
      ),
    [days],
  );
  const totalItems = allItems.length;
  const totalMinutes = allItems.reduce(
    (sum, item) => sum + (Number(item.estimated_minutes) || 0),
    0,
  );
  const activeDays = days.filter((day) => (day.items ?? []).length > 0);
  const coveredTopicIds = new Set(
    allItems
      .filter((item) => item.task_type === "learn" || item.task_type === "practice")
      .map((item) => item.topic_id)
      .filter(Boolean),
  );
  const unscheduledTopics = includedTopics.filter((topic) => !coveredTopicIds.has(topic.id));
  const lockedTopicIds = new Set(
    days
      .filter((day) => day.is_locked)
      .flatMap((day) => (day.items ?? []).map((item) => item.topic_id))
      .filter(Boolean),
  );

  const dayWarnings =
    capacityMinutes > 0
      ? days
          .filter((day) => (day.items ?? []).length > 0 && dayTotalMinutes(day) > capacityMinutes)
          .map(
            (day) =>
              `${formatDisplayDate(day.plan_date, "EEE, d MMM")} has ${formatMinutes(
                dayTotalMinutes(day),
              )} planned, above your ${formatMinutes(capacityMinutes)} daily capacity. Edit the day or regenerate it.`,
          )
      : [];
  const coverageWarnings =
    unscheduledTopics.length > 0
      ? [
          `No learning or practice session is planned for ${unscheduledTopics.length} included ${
            unscheduledTopics.length === 1 ? "topic" : "topics"
          }: ${unscheduledTopics.map((topic) => topic.name).join(", ")}.${
            editable ? " Add a session or regenerate the plan." : " This plan was approved with that gap."
          }`,
        ]
      : [];
  const checkWarnings = [...coverageWarnings, ...dayWarnings];
  const storedWarnings = Array.isArray(feasibility.warnings) ? feasibility.warnings : [];
  const aiNotes = Array.isArray(parameters.ai_notes) ? parameters.ai_notes : [];
  const hasAnyWarnings = checkWarnings.length + storedWarnings.length + aiNotes.length > 0;

  const revisionSchedule = useMemo(() => {
    const map = new Map();
    for (const day of days) {
      for (const item of day.items ?? []) {
        if (item.task_type !== "revise" || !item.topic_id) continue;
        const topic = topicById.get(item.topic_id);
        if (!topic) continue;
        if (!map.has(topic.id)) map.set(topic.id, new Set());
        map.get(topic.id).add(day.plan_date);
      }
    }
    return [...map.entries()]
      .map(([topicId, dates]) => ({ topic: topicById.get(topicId), dates: [...dates].sort() }))
      .sort((a, b) => a.topic.name.localeCompare(b.topic.name));
  }, [days, topicById]);

  const mockItems = allItems.filter((item) => item.task_type === "mock");
  const lockedDates = days.filter((day) => day.is_locked).map((day) => day.plan_date);

  const settingsRows = [
    ["Start date", parameters.start_date ? formatDisplayDate(parameters.start_date, "d MMM yyyy") : "—"],
    [
      "Target deadline",
      parameters.target_deadline
        ? formatDisplayDate(parameters.target_deadline, "d MMM yyyy")
        : "No fixed target (estimated finish used)",
    ],
    [
      "Daily study hours",
      parameters.daily_study_hours != null ? `${parameters.daily_study_hours} h` : "—",
    ],
    ["Daily planning capacity", capacityMinutes > 0 ? formatMinutes(capacityMinutes) : "—"],
    [
      "Weekly study days",
      (Array.isArray(parameters.weekly_study_days) ? parameters.weekly_study_days : [])
        .map((day) => WEEK_DAY_LABELS[day] ?? day)
        .join(", ") || "—",
    ],
    [
      "Preparation level",
      PREPARATION_LEVEL_LABELS[parameters.preparation_level] ??
        parameters.preparation_level ??
        "—",
    ],
    ["Intensity", INTENSITY_LABELS[parameters.intensity] ?? parameters.intensity ?? "—"],
    ["Revision sessions", parameters.include_revision === false ? "No" : "Yes"],
    ["Mock tests", parameters.include_mock === false ? "No" : "Yes"],
    [
      "Holidays skipped",
      Array.isArray(parameters.holidays) && parameters.holidays.length > 0
        ? parameters.holidays.map((date) => formatDisplayDate(date, "d MMM")).join(", ")
        : "None",
    ],
    [
      "Locked days kept on regenerate",
      lockedDates.length > 0
        ? lockedDates.map((date) => formatDisplayDate(date, "d MMM")).join(", ")
        : "None",
    ],
  ];

  // -------------------------------------------------------------------------
  // Local state helpers after successful actions
  // -------------------------------------------------------------------------

  async function runAction(key, work, { errorTitle, onError } = {}) {
    if (busy) return;
    setBusy(key);
    const report = (message) => {
      if (onError) onError(message);
      else toast.error(errorTitle, message, { duration: 8000 });
    };
    try {
      const result = await work();
      if (!result?.ok) report(result?.message || "Try again.");
    } catch {
      report("Try again in a moment.");
    } finally {
      setBusy("");
    }
  }

  function applyItem(item) {
    setDays((prev) =>
      prev.map((day) => {
        const current = day.items ?? [];
        if (day.id !== item.plan_day_id) {
          return { ...day, items: current.filter((entry) => entry.id !== item.id) };
        }
        return {
          ...day,
          items: current.some((entry) => entry.id === item.id)
            ? current.map((entry) => (entry.id === item.id ? item : entry))
            : [...current, item],
        };
      }),
    );
  }

  function handleDayRegenerated(newDay) {
    setDays((prev) =>
      prev.map((day) =>
        day.id === newDay.id
          ? {
              ...day,
              note: newDay.note ?? null,
              is_locked: Boolean(newDay.is_locked),
              items: newDay.items ?? [],
            }
          : day,
      ),
    );
  }

  function toggleLock(day) {
    runAction(
      `lock:${day.id}`,
      async () => {
        const result = await setPlanDayLock({
          generation_id: proposal.id,
          day_id: day.id,
          locked: !day.is_locked,
        });
        if (result?.ok) {
          setDays((prev) =>
            prev.map((entry) =>
              entry.id === day.id ? { ...entry, is_locked: Boolean(result.day.is_locked) } : entry,
            ),
          );
          toast.success(result.message || "Day updated.");
        }
        return result;
      },
      { errorTitle: "Could not change the day lock" },
    );
  }

  function addBreak(day) {
    runAction(
      `break:${day.id}`,
      async () => {
        const result = await addPlanItem({
          generation_id: proposal.id,
          day_id: day.id,
          topic_id: null,
          title: "Break",
          task_type: "buffer",
          estimated_minutes: 15,
          priority: "low",
        });
        if (result?.ok) {
          applyItem(result.item);
          toast.success(result.message || "Break added.");
        }
        return result;
      },
      { errorTitle: "Could not add the break" },
    );
  }

  function openRevisionModal(day) {
    const first = includedTopics[0] ?? null;
    setItemModal({
      mode: "add",
      dayId: day.id,
      initialType: "revise",
      initialTitle: first ? `Revise: ${first.name}` : "Revision session",
    });
  }

  function openMockModal(day) {
    setItemModal({
      mode: "add",
      dayId: day.id,
      initialType: "mock",
      initialTitle: "Mock test",
    });
  }

  function confirmDeleteItem() {
    const target = deleteTarget;
    if (!target) return;
    runAction(
      "delete",
      async () => {
        const result = await deletePlanItem({ id: target.id });
        if (result?.ok) {
          setDays((prev) =>
            prev.map((day) => ({
              ...day,
              items: (day.items ?? []).filter((entry) => entry.id !== target.id),
            })),
          );
          setDeleteTarget(null);
          toast.success(result.message || "Item removed.");
        }
        return result;
      },
      { errorTitle: "Could not remove the item" },
    );
  }

  function confirmExcludeTopic() {
    const topic = excludeTarget;
    if (!topic) return;
    runAction(
      "exclude",
      async () => {
        const result = await excludePlanTopic({ generation_id: proposal.id, topic_id: topic.id });
        if (result?.ok) {
          if (Array.isArray(result.included_topic_ids)) {
            setIncludedIds(result.included_topic_ids);
          } else {
            setIncludedIds((prev) => prev.filter((id) => id !== topic.id));
          }
          setDays((prev) =>
            prev.map((day) => ({
              ...day,
              items: (day.items ?? []).filter((item) => item.topic_id !== topic.id),
            })),
          );
          setExcludeTarget(null);
          toast.success(result.message || "Topic excluded from this plan.");
        }
        return result;
      },
      { errorTitle: "Could not exclude the topic" },
    );
  }

  function handleApprove(payload) {
    setApprovalError("");
    runAction(
      "approve",
      async () => {
        const result = await approvePlan({ generation_id: proposal.id, ...payload });
        if (result?.ok) {
          toast.success("Plan saved", result.message || "Tasks added to your planner.");
          for (const warning of result.warnings ?? []) {
            toast.error("Note", warning, { duration: 9000 });
          }
          setApprovalOpen(false);
          router.refresh();
        }
        return result;
      },
      { onError: setApprovalError },
    );
  }

  function confirmDiscard() {
    runAction(
      "discard",
      async () => {
        const result = await discardPlan({ generation_id: proposal.id });
        if (result?.ok) {
          toast.success(result.message || "Draft proposal discarded.");
          setDiscardOpen(false);
          router.push(`/goals/${goal.id}`);
          router.refresh();
        }
        return result;
      },
      { errorTitle: "Could not discard the proposal" },
    );
  }

  return (
    <div>
      <Link
        href={`/goals/${goal.id}`}
        className={buttonClass({ variant: "ghost", size: "sm", className: "mb-4 -ml-2" })}
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to goal
      </Link>

      <PageHeader
        eyebrow="AI study plan"
        title={editable ? "Proposed study plan" : "Approved study plan"}
        description={
          editable
            ? "This is a proposal. Nothing is added to your planner until you approve it. Review the days, edit what you need, then approve."
            : "This plan is approved. Its items were added to your planner as tasks. You can edit or delete them in the Daily Planner."
        }
        actions={
          editable ? (
            <>
              {ai.configured ? (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setRegen({ mode: "full" })}
                  title="Create a fresh draft proposal with the same settings. Locked days stay."
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Regenerate plan
                </Button>
              ) : null}
              <Button
                variant="ghost"
                size="sm"
                className="text-bad hover:bg-bad/10 hover:text-rose-300"
                onClick={() => setDiscardOpen(true)}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Discard draft
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setApprovalError("");
                  setApprovalOpen(true);
                }}
                disabled={totalItems === 0 || includedIds.length === 0}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                Approve and save
              </Button>
            </>
          ) : (
            <>
              <Link
                href={`/goals/${goal.id}`}
                className={buttonClass({ variant: "secondary", size: "sm" })}
              >
                Open goal
              </Link>
              <Link
                href="/planner?view=list"
                className={buttonClass({ variant: "primary", size: "sm" })}
              >
                Open planner
              </Link>
            </>
          )
        }
      />

      <div className="-mt-3 mb-6 flex flex-wrap items-center gap-2">
        <Badge variant={approved ? "success" : "warning"}>
          {approved ? "Approved" : "Proposed — not saved yet"}
        </Badge>
        <Badge variant="outline">
          {proposal.provider && proposal.model
            ? `${proposal.provider} · ${proposal.model}`
            : "Provider not recorded"}
        </Badge>
        <Badge variant="outline">
          Created {formatDisplayDate(String(proposal.created_at).slice(0, 10), "d MMM yyyy")}
        </Badge>
        {approved && proposal.approved_at ? (
          <Badge variant="outline">
            Approved {formatDisplayDate(String(proposal.approved_at).slice(0, 10), "d MMM yyyy")}
          </Badge>
        ) : null}
        {parameters.target_deadline ? (
          <Badge variant="outline">
            Target {formatDisplayDate(parameters.target_deadline, "d MMM yyyy")}
          </Badge>
        ) : null}
        <Badge variant="outline">
          {goal.deadline
            ? `Goal deadline ${formatDisplayDate(goal.deadline, "d MMM yyyy")}`
            : "Goal has no fixed deadline"}
        </Badge>
        <Link href={`/goals/${goal.id}`} className={GOAL_BADGE_CLASS} title={goal.title}>
          Goal: {goal.title}
        </Link>
      </div>

      {editable ? (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-accent/25 bg-accent/[0.05] px-4 py-3 text-xs leading-relaxed text-cyan-50">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
          <span>
            <span className="font-medium text-ink">Nothing is saved to your planner yet.</span> This
            proposal only becomes real tasks after you click <strong>Approve and save</strong> and
            confirm. Your existing tasks, completed tasks and locked tasks are not changed.
          </span>
        </div>
      ) : (
        <div className="mb-6 flex items-start gap-2.5 rounded-xl border border-ok/30 bg-ok/[0.06] px-4 py-3 text-xs leading-relaxed text-emerald-100">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" aria-hidden="true" />
          <span>
            This plan was approved{proposal.approved_at ? ` on ${formatDisplayDate(String(proposal.approved_at).slice(0, 10), "d MMM yyyy")}` : ""}. Its items
            are now tasks in your planner for this goal. Edit or delete them in the Daily Planner.
          </span>
        </div>
      )}

      {editable && totalItems === 0 ? (
        <div className="mb-6 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-xs leading-relaxed text-amber-100">
          This proposal has no items left. Add items to a day, regenerate the plan, or discard the
          draft.
        </div>
      ) : null}

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Plan summary</CardTitle>
            <CardDescription>
              {proposal.summary ||
                "No summary was written by the AI. The day list below shows the full proposal."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
              <StatTile label="Total planned time" value={formatMinutes(totalMinutes)} />
              <StatTile label="Items" value={String(totalItems)} />
              <StatTile label="Days with items" value={String(activeDays.length)} />
              <StatTile
                label="Topics scheduled"
                value={`${includedTopics.filter((topic) => coveredTopicIds.has(topic.id)).length} of ${includedIds.length}`}
              />
              <StatTile
                label="Estimated finish"
                value={
                  feasibility.plannedEndDate
                    ? formatDisplayDate(feasibility.plannedEndDate, "d MMM yyyy")
                    : "—"
                }
              />
              <StatTile
                label="Daily capacity"
                value={capacityMinutes > 0 ? formatMinutes(capacityMinutes) : "—"}
              />
            </dl>

            {feasibility.requiredMinutes != null ? (
              <p className="rounded-lg border border-line bg-panel-2/30 px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
                <span className="font-medium text-ink">Time check before AI:</span> about{" "}
                {formatMinutes(Number(feasibility.requiredMinutes) || 0)} of study needed for{" "}
                {feasibility.includedCount ?? includedIds.length} included{" "}
                {(feasibility.includedCount ?? includedIds.length) === 1 ? "topic" : "topics"};
                {" "}
                {feasibility.availableMinutes != null
                  ? `about ${formatMinutes(Number(feasibility.availableMinutes) || 0)} available in ${feasibility.availableStudyDays ?? 0} study days.`
                  : "no target deadline was set, so the finish date was estimated from your hours."}{" "}
                These are estimates, not guarantees.
              </p>
            ) : null}

            <details className="rounded-lg border border-line bg-panel-2/40">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
                <Info className="h-3.5 w-3.5" aria-hidden="true" />
                Settings used for this plan
              </summary>
              <div className="border-t border-line px-3.5 py-3">
                <dl className="grid gap-x-4 gap-y-2 text-xs sm:grid-cols-2">
                  {settingsRows.map(([label, value]) => (
                    <div key={label} className="flex items-baseline justify-between gap-3 sm:block">
                      <dt className="text-ink-faint">{label}</dt>
                      <dd className="mt-0.5 break-words text-ink">{value}</dd>
                    </div>
                  ))}
                </dl>
                {Array.isArray(feasibility.notes) && feasibility.notes.length > 0 ? (
                  <ul className="mt-3 list-disc space-y-1 border-t border-line pt-2.5 pl-4 text-xs leading-relaxed text-ink-faint">
                    {feasibility.notes.map((note, index) => (
                      <li key={index}>{note}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </details>
          </CardContent>
        </Card>

        {hasAnyWarnings ? (
          <Card className="border-warn/30 bg-warn/[0.03]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-[15px]">
                <AlertTriangle className="h-4 w-4 text-warn" aria-hidden="true" />
                {editable ? "Check these before you approve" : "Plan notes"}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {checkWarnings.length + storedWarnings.length > 0 ? (
                <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink-muted">
                  {[...checkWarnings, ...storedWarnings].map((warning, index) => (
                    <li key={index}>{warning}</li>
                  ))}
                </ul>
              ) : null}
              {aiNotes.length > 0 ? (
                <div>
                  <p className="text-xs font-medium text-ink">Notes from the AI</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink-muted">
                    {aiNotes.map((note, index) => (
                      <li key={index}>{note}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-4">
            {days.length === 0 ? (
              <p className="rounded-xl border border-line bg-panel/60 px-4 py-5 text-sm text-ink-muted">
                This proposal has no days. Regenerate it or discard the draft.
              </p>
            ) : null}

            {days.map((day) => {
              const minutes = dayTotalMinutes(day);
              const over = capacityMinutes > 0 && minutes > capacityMinutes;
              const canEditDay = editable && !day.is_locked;
              return (
                <Card key={day.id} className={day.is_locked ? "border-accent/30" : undefined}>
                  <CardHeader className="gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <CardTitle className="flex flex-wrap items-center gap-2 text-[15px]">
                        <span>{formatDisplayDate(day.plan_date, "EEE, d MMM yyyy")}</span>
                        {day.plan_date === today ? <Badge variant="accent">Today</Badge> : null}
                        {day.is_locked ? (
                          <Badge variant="outline">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            Locked
                          </Badge>
                        ) : null}
                        {over ? <Badge variant="warning">Over capacity</Badge> : null}
                      </CardTitle>
                      <p className={cn("mt-1 text-xs", over ? "text-warn" : "text-ink-faint")}>
                        {formatMinutes(minutes)} planned
                        {capacityMinutes > 0 ? ` of ${formatMinutes(capacityMinutes)} daily capacity` : ""}
                      </p>
                    </div>
                    {editable ? (
                      <div className="flex flex-wrap items-center gap-1">
                        {ai.configured && !day.is_locked ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setRegen({ mode: "day", day })}
                            title="Ask the AI for new items for this day"
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            Regenerate day
                          </Button>
                        ) : null}
                        <Button
                          variant={day.is_locked ? "secondary" : "ghost"}
                          size="sm"
                          onClick={() => toggleLock(day)}
                          loading={busy === `lock:${day.id}`}
                          aria-pressed={Boolean(day.is_locked)}
                        >
                          {day.is_locked ? (
                            <Unlock className="h-3.5 w-3.5" aria-hidden="true" />
                          ) : (
                            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          {day.is_locked ? "Unlock day" : "Lock day"}
                        </Button>
                      </div>
                    ) : null}
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {day.note ? (
                      <p className="rounded-lg border border-line bg-panel-2/30 px-3 py-2 text-xs leading-relaxed text-ink-muted">
                        {day.note}
                      </p>
                    ) : null}

                    {(day.items ?? []).length === 0 ? (
                      <p className="rounded-lg border border-dashed border-line px-3.5 py-4 text-center text-xs text-ink-faint">
                        No items on this day.
                      </p>
                    ) : (
                      <ul className="divide-y divide-line rounded-lg border border-line">
                        {(day.items ?? []).map((item) => {
                          const topic = item.topic_id ? topicById.get(item.topic_id) ?? null : null;
                          return (
                            <li
                              key={item.id}
                              className="flex flex-wrap items-start justify-between gap-2 px-3.5 py-2.5"
                            >
                              <div className="min-w-0 flex-1 basis-56">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <Badge variant={TASK_TYPE_BADGE[item.task_type] ?? "neutral"}>
                                    {TASK_TYPE_LABELS[item.task_type] ?? item.task_type}
                                  </Badge>
                                  <p className="break-words text-sm font-medium text-ink">
                                    {item.task_title}
                                  </p>
                                </div>
                                <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-faint">
                                  <span>{formatMinutes(item.estimated_minutes)}</span>
                                  <span>{itemPath(item, topic)}</span>
                                </p>
                              </div>
                              <div className="flex flex-wrap items-center gap-1">
                                <Badge variant={PRIORITY_BADGE[item.priority] ?? "neutral"}>
                                  {PRIORITY_LABELS[item.priority] ?? item.priority}
                                </Badge>
                                {canEditDay ? (
                                  <>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 px-2"
                                      onClick={() =>
                                        setItemModal({
                                          mode: "edit",
                                          dayId: day.id,
                                          item,
                                          focusDay: false,
                                        })
                                      }
                                      aria-label={`Edit ${item.task_title}`}
                                      title="Edit this item"
                                    >
                                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 px-2"
                                      onClick={() =>
                                        setItemModal({
                                          mode: "edit",
                                          dayId: day.id,
                                          item,
                                          focusDay: true,
                                        })
                                      }
                                      aria-label={`Move ${item.task_title} to another day`}
                                      title="Move to another day"
                                    >
                                      <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Button>
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-7 px-2 text-bad hover:bg-bad/10 hover:text-rose-300"
                                      onClick={() => setDeleteTarget(item)}
                                      aria-label={`Remove ${item.task_title}`}
                                      title="Remove this item"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Button>
                                  </>
                                ) : null}
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    )}

                    {canEditDay ? (
                      <div className="flex flex-wrap items-center gap-1 border-t border-line pt-3">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            setItemModal({
                              mode: "add",
                              dayId: day.id,
                              initialType: "learn",
                              initialTitle: "",
                            })
                          }
                        >
                          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                          Add item
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => addBreak(day)}
                          loading={busy === `break:${day.id}`}
                        >
                          <Coffee className="h-3.5 w-3.5" aria-hidden="true" />
                          Add break
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => openRevisionModal(day)}>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Add revision
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => openMockModal(day)}>
                          <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                          Add mock test
                        </Button>
                      </div>
                    ) : null}

                    {editable && day.is_locked ? (
                      <p className="text-xs leading-relaxed text-ink-faint">
                        Locked days stay the same when you regenerate the plan. Unlock the day to
                        edit it.
                      </p>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Revision schedule</CardTitle>
                <CardDescription>
                  Revision sessions planned for each topic in this proposal.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {revisionSchedule.length === 0 ? (
                  <p className="text-xs leading-relaxed text-ink-faint">
                    No revision sessions are in this plan.
                    {editable ? " Use Add revision on any unlocked day to add one." : ""}
                  </p>
                ) : (
                  <ul className="space-y-2.5">
                    {revisionSchedule.map(({ topic, dates }) => (
                      <li key={topic.id}>
                        <p className="text-sm text-ink">{topic.name}</p>
                        <div className="mt-1 flex flex-wrap gap-1">
                          {dates.map((date) => (
                            <Badge key={date} variant="outline">
                              {formatDisplayDate(date, "EEE, d MMM")}
                            </Badge>
                          ))}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                {mockItems.length > 0 ? (
                  <div className="border-t border-line pt-3">
                    <p className="text-xs font-medium uppercase tracking-[0.1em] text-ink-faint">
                      Mock tests
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs text-ink-muted">
                      {mockItems.map((item) => (
                        <li key={item.id}>
                          {formatDisplayDate(item.plan_date, "EEE, d MMM")} · {item.task_title} ·{" "}
                          {formatMinutes(item.estimated_minutes)}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Topics in this plan</CardTitle>
                <CardDescription>
                  {includedIds.length} included · {excludedTopics.length} left out
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {includedTopics.length === 0 ? (
                  <p className="text-xs leading-relaxed text-ink-faint">
                    No topics are included in this draft. Regenerate it or discard the draft.
                  </p>
                ) : (
                  <ul className="scrollbar-slim max-h-80 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                    {includedTopics.map((topic) => {
                      const scheduled = coveredTopicIds.has(topic.id);
                      const locked = lockedTopicIds.has(topic.id);
                      return (
                        <li
                          key={topic.id}
                          className="flex items-start justify-between gap-2 px-3 py-2.5"
                        >
                          <div className="min-w-0">
                            <p className="break-words text-sm text-ink">{topic.name}</p>
                            <p className="mt-0.5 text-xs text-ink-faint">
                              {topic.subject_name || "General"}
                              {topic.chapter_name ? ` · ${topic.chapter_name}` : ""}
                            </p>
                            <div className="mt-1">
                              {scheduled ? (
                                <Badge variant="success">Scheduled</Badge>
                              ) : (
                                <Badge variant="warning">Not scheduled</Badge>
                              )}
                            </div>
                          </div>
                          {editable ? (
                            <Button
                              variant="ghost"
                              size="sm"
                              className="h-7 shrink-0 px-2 text-bad hover:bg-bad/10 hover:text-rose-300"
                              onClick={() => setExcludeTarget(topic)}
                              disabled={locked}
                              title={
                                locked
                                  ? "This topic has sessions on a locked day. Unlock the day first."
                                  : "Leave this topic out of the plan"
                              }
                            >
                              Exclude
                            </Button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}

                {excludedTopics.length > 0 ? (
                  <div className="border-t border-line pt-3">
                    <p className="text-xs font-medium text-ink">Left out of this plan</p>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {excludedTopics.map((topic) => (
                        <Badge key={topic.id} variant="outline">
                          {topic.name}
                        </Badge>
                      ))}
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                      These topics stay in your goal. They are not scheduled here and stay excluded
                      when you regenerate this plan.
                    </p>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>

      {itemModal ? (
        <PlanItemModal
          open
          onClose={() => setItemModal(null)}
          mode={itemModal.mode}
          generationId={proposal.id}
          item={itemModal.item ?? null}
          day={days.find((entry) => entry.id === itemModal.dayId) ?? null}
          days={days}
          topics={includedTopics}
          initialType={itemModal.initialType ?? "learn"}
          initialTitle={itemModal.initialTitle ?? ""}
          focusDay={Boolean(itemModal.focusDay)}
          onSaved={applyItem}
        />
      ) : null}

      {approvalOpen ? (
        <PlanApprovalModal
          open
          onClose={() => (busy ? null : setApprovalOpen(false))}
          onConfirm={handleApprove}
          loading={busy === "approve"}
          error={approvalError}
          goal={goal}
          totals={{
            itemCount: totalItems,
            dayCount: activeDays.length,
            totalMinutes,
            firstDate: activeDays[0]?.plan_date ?? null,
            lastDate: activeDays[activeDays.length - 1]?.plan_date ?? null,
            unscheduledNames: unscheduledTopics.map((topic) => topic.name),
          }}
          targetDeadline={parameters.target_deadline ?? null}
          taskCounts={taskCounts}
        />
      ) : null}

      {regen ? (
        <PlanRegenerateModal
          open
          onClose={() => setRegen(null)}
          mode={regen.mode}
          proposal={proposal}
          day={regen.day ?? null}
          topics={topics}
          includedTopicIds={includedIds}
          ai={ai}
          today={today}
          onDayRegenerated={handleDayRegenerated}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (busy ? null : setDeleteTarget(null))}
        onConfirm={confirmDeleteItem}
        loading={busy === "delete"}
        title={deleteTarget ? `Remove "${deleteTarget.task_title}"?` : "Remove item?"}
        description="This removes the item from the proposal. It is not in your planner yet, so no planner task is deleted."
        confirmLabel="Remove item"
      />

      <ConfirmDialog
        open={Boolean(excludeTarget)}
        onClose={() => (busy ? null : setExcludeTarget(null))}
        onConfirm={confirmExcludeTopic}
        loading={busy === "exclude"}
        title={excludeTarget ? `Leave out "${excludeTarget.name}"?` : "Leave out topic?"}
        description="This removes the topic's items from the proposal and keeps the topic in your goal. It stays excluded when you regenerate this plan. Topics with sessions on a locked day must wait for the day to be unlocked."
        confirmLabel="Exclude topic"
      />

      <ConfirmDialog
        open={discardOpen}
        onClose={() => (busy ? null : setDiscardOpen(false))}
        onConfirm={confirmDiscard}
        loading={busy === "discard"}
        title="Discard this draft proposal?"
        description="This deletes the draft days and items. Your goal, planner tasks and completed study history are not changed. This cannot be undone."
        confirmLabel="Discard draft"
      />
    </div>
  );
}
