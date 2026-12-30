"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { CheckCircle, Clock, Inbox, MoveRight, Plus, Trash2 } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button from "@/components/ui/button";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import EmptyState from "@/components/ui/empty-state";
import { useToast } from "@/components/ui/toast";
import { deleteRevision } from "@/app/actions/revision";
import { formatDisplayDate } from "@/lib/goals/duration";
import { MASTERY_LABELS } from "@/lib/mastery/constants";
import {
  revisionStatus,
  REVISION_STATUS_LABELS,
  REVISION_STATUS_BADGE,
  revisionPriority,
  REVISION_PRIORITY_LABELS,
  REVISION_PRIORITY_BADGE,
} from "@/lib/revision/schedule";
import { DEFAULT_REVISION_INTERVALS } from "@/lib/revision/constants";

const RevisionModalsClient = dynamic(() => import("./revision-modals"), {
  ssr: false,
  loading: () => (
    <div className="rounded-xl border border-line bg-panel/40" aria-hidden="true" />
  ),
});

const STATUS_TABS = ["due", "overdue", "upcoming", "revised"];

function priorityLabel(score) {
  if (score >= 60) return "high";
  if (score >= 30) return "medium";
  return "low";
}

function RevisionView({
  revisions = [],
  topics = [],
  subjects = [],
  masteryMap = new Map(),
  incompleteMistakesCountMap = new Map(),
  profile,
  today,
}) {
  const router = useRouter();
  const { toast } = useToast();

  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const [addModal, setAddModal] = useState(null);
  const [completeModal, setCompleteModal] = useState(null);
  const [rescheduleModal, setRescheduleModal] = useState(null);
  const [intervalsModal, setIntervalsModal] = useState(null);
  const [activeTab, setActiveTab] = useState("all");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletePending, setDeletePending] = useState(false);

  const sorted = useMemo(
    () =>
      [...revisions].sort((a, b) =>
        String(a.scheduled_date).localeCompare(String(b.scheduled_date)),
      ),
    [revisions],
  );

  const visible =
    activeTab === "all"
      ? sorted
      : sorted.filter((rev) => revisionStatus(rev, today) === activeTab);

  async function confirmDelete() {
    if (!deleteTarget || deletePending) return;
    setDeletePending(true);
    try {
      const result = await deleteRevision({ id: deleteTarget.id });
      if (!result?.ok) {
        toast.error("Could not delete revision", result?.message || "Try again.");
        return;
      }
      toast.success(result.message || "Revision deleted.");
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("Could not delete revision", "Try again in a moment.");
    } finally {
      setDeletePending(false);
    }
  }

  function closeModals() {
    setAddModal(null);
    setCompleteModal(null);
    setRescheduleModal(null);
    setIntervalsModal(null);
  }

  function closeAll() {
    closeModals();
    router.refresh();
  }

  return (
    <div>
      <PageHeader
        eyebrow="Revision"
        title="Revision Center"
        description="Schedule spaced revisions for weak topics. Priority is suggested from your mastery, unresolved mistakes and last revision date."
        actions={
          <>
            <Button onClick={() => setAddModal({ open: true })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add revision
            </Button>
            <Button variant="secondary" onClick={() => setIntervalsModal({ open: true })}>
              <Clock className="h-4 w-4" aria-hidden="true" />
              Intervals
            </Button>
          </>
        }
      />

      {revisions.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No revisions yet"
          description="Add a revision to start spaced practice. Pick a topic and a date, then complete it when you revise."
        >
          <Button onClick={() => setAddModal({ open: true })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New revision
          </Button>
        </EmptyState>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter revisions">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "all"}
              onClick={() => setActiveTab("all")}
              className={`rounded-lg border px-3 py-2 text-sm transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${activeTab === "all" ? "border-accent/60 bg-panel/80 text-ink" : "border-line bg-panel/60 text-ink-muted"}`}
            >
              All ({sorted.length})
            </button>
            {STATUS_TABS.map((status) => {
              const count = sorted.filter((rev) => revisionStatus(rev, today) === status).length;
              return (
                <button
                  key={status}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === status}
                  onClick={() => setActiveTab(status)}
                  className={`rounded-lg border px-3 py-2 text-sm transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${activeTab === status ? "border-accent/60 bg-panel/80 text-ink" : "border-line bg-panel/60 text-ink-muted"}`}
                >
                  {REVISION_STATUS_LABELS[status] ?? status} ({count})
                </button>
              );
            })}
          </div>

          <section aria-label="Revision list">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight text-ink">Revision list</h2>
              <span className="text-xs text-ink-faint">
                Showing {visible.length} of {sorted.length} revision{sorted.length === 1 ? "" : "s"}
              </span>
            </div>

            {visible.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title="No revisions in this tab"
                description="Pick another tab to see the rest of your revisions."
              />
            ) : (
              <ul className="space-y-3">
                {visible.map((rev) => {
                  const topic = topicMap.get(rev.topic_id);
                  const subject = topic ? subjectMap.get(topic.subject_id) : null;
                  const entry = masteryMap.get(rev.topic_id) ?? null;
                  const masteryLevel = entry?.computed?.level ?? entry?.level ?? "not_started";
                  const unresolvedMistakes = incompleteMistakesCountMap.get(rev.topic_id) ?? 0;
                  const status = revisionStatus(rev, today);
                  const priority = revisionPriority({
                    masteryLevel,
                    unresolvedMistakes,
                    lastRevisedAt: entry?.row?.last_revised_at ?? null,
                    importance: topic?.importance ?? null,
                    scheduledDate: rev.completed_at ? null : rev.scheduled_date,
                    today,
                  });
                  const level = priorityLabel(priority.score);
                  const lastStudied = entry?.row?.last_studied_at
                    ? formatDisplayDate(String(entry.row.last_studied_at).slice(0, 10), "d MMM yyyy")
                    : "";

                  return (
                    <li key={rev.id} className="rounded-xl border border-line bg-panel/60 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 basis-60">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-sm font-semibold text-ink">
                              {topic ? topic.name : "Unknown topic"}
                            </h3>
                            <Badge variant={REVISION_STATUS_BADGE[status] ?? "neutral"}>
                              {REVISION_STATUS_LABELS[status] ?? status}
                            </Badge>
                            {priority.score > 0 ? (
                              <Badge variant={REVISION_PRIORITY_BADGE[level] ?? "neutral"}>
                                {REVISION_PRIORITY_LABELS.find((item) => item.value === level)?.label ??
                                  "Medium priority"}
                              </Badge>
                            ) : null}
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-faint">
                            <span>{formatDisplayDate(String(rev.scheduled_date).slice(0, 10), "d MMM yyyy")}</span>
                            {subject ? <span className="text-accent">{subject.name}</span> : null}
                            {topic?.chapter_name ? <span>{topic.chapter_name}</span> : null}
                            {rev.interval_days ? <span>{rev.interval_days} day gap</span> : null}
                          </p>
                          {rev.notes ? (
                            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">{rev.notes}</p>
                          ) : null}
                          {priority.reasons.length > 0 ? (
                            <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                              Why this priority: {priority.reasons.join("; ")}.
                            </p>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {!rev.completed_at ? (
                            <>
                              <Button
                                variant="secondary"
                                size="icon"
                                aria-label={`Complete revision for ${topic ? topic.name : "this topic"}`}
                                title="Complete revision"
                                onClick={() =>
                                  setCompleteModal({ ...rev, topic_name: topic ? topic.name : "" })
                                }
                              >
                                <CheckCircle className="h-4 w-4" aria-hidden="true" />
                              </Button>
                              <Button
                                variant="secondary"
                                size="icon"
                                aria-label={`Reschedule revision for ${topic ? topic.name : "this topic"}`}
                                title="Reschedule revision"
                                onClick={() =>
                                  setRescheduleModal({ ...rev, topic_name: topic ? topic.name : "" })
                                }
                              >
                                <MoveRight className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </>
                          ) : null}
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label={`Delete revision for ${topic ? topic.name : "this topic"}`}
                            title="Delete revision"
                            onClick={() => setDeleteTarget({ ...rev, topic_name: topic ? topic.name : "" })}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <div className="rounded-lg border border-line bg-panel-2/40 px-3 py-2">
                          <dt className="text-[11px] text-ink-faint">Last studied</dt>
                          <dd className="mt-0.5 text-sm text-ink">{lastStudied || "—"}</dd>
                        </div>
                        <div className="rounded-lg border border-line bg-panel-2/40 px-3 py-2">
                          <dt className="text-[11px] text-ink-faint">Mastery level</dt>
                          <dd className="mt-0.5 text-sm text-ink">
                            {MASTERY_LABELS[masteryLevel] ?? "Not started"}
                          </dd>
                        </div>
                        <div className="rounded-lg border border-line bg-panel-2/40 px-3 py-2">
                          <dt className="text-[11px] text-ink-faint">Unresolved mistakes</dt>
                          <dd className="mt-0.5 text-sm text-ink">{unresolvedMistakes}</dd>
                        </div>
                      </dl>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <p className="mt-5 text-xs leading-relaxed text-ink-faint">
            A spaced revision schedule is a guide. It helps you plan reviews, but it does not
            guarantee retention.
          </p>
        </>
      )}

      <RevisionModalsClient
        addModal={addModal}
        completeModal={completeModal}
        rescheduleModal={rescheduleModal}
        intervalsModal={intervalsModal}
        onClose={closeModals}
        onSaved={closeAll}
        today={today}
        incompleteTopics={topics}
        masteryMap={masteryMap}
        incompleteMistakesCountMap={incompleteMistakesCountMap}
        profile={profile}
        profileIntervals={profile?.revision_intervals ?? DEFAULT_REVISION_INTERVALS}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (deletePending ? null : setDeleteTarget(null))}
        onConfirm={confirmDelete}
        loading={deletePending}
        title={
          deleteTarget?.topic_name
            ? `Delete the revision for "${deleteTarget.topic_name}"?`
            : "Delete this revision?"
        }
        description="This removes the revision from your schedule. This cannot be undone."
        confirmLabel="Delete revision"
      />
    </div>
  );
}

export default RevisionView;
