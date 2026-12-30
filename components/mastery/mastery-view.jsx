"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Layers, Pencil, Target } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button, { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import Progress from "@/components/ui/progress";
import MasteryModal from "@/components/mastery/mastery-modal";
import { buildSubjectViews } from "@/lib/goals/view";
import { computeMasteryLevel, summarizeMastery } from "@/lib/mastery/mastery";
import { MASTERY_BADGE, MASTERY_LABELS } from "@/lib/mastery/constants";
import { GOAL_STATUS_LABELS } from "@/lib/validation/goals";
import { cn } from "@/lib/utils";

const STATUS_BADGE = { active: "success", paused: "warning", archived: "neutral" };

const EMPTY_MASTERY = { row: null, computed: computeMasteryLevel({}) };

function masteryLine(topic, entry) {
  const parts = [];
  if (topic.chapter_name) parts.push(topic.chapter_name);
  if (entry.computed.accuracyPercent != null) {
    parts.push(`Accuracy ${entry.computed.accuracyPercent}% (${entry.computed.attempted} attempted)`);
  }
  if (entry.computed.selfAssessment != null) {
    parts.push(`Self-rating ${entry.computed.selfAssessment}/5`);
  }
  if (Number(topic.importance) >= 4) parts.push("High importance");
  return parts.join(" · ");
}

/**
 * Subjects & Topics with topic mastery. Completion comes from linked study
 * tasks (lib/progress.js). Mastery level comes from practice data and
 * self-assessment (lib/mastery/mastery.js). Both are computed, never stored
 * twice.
 */
export default function MasteryView({
  goals,
  subjects,
  topics,
  tasks,
  mastery,
  requestedGoal,
  today,
}) {
  const router = useRouter();
  const [modalTopic, setModalTopic] = useState(null);

  const masteryByTopic = useMemo(() => {
    const map = new Map();
    for (const row of mastery) {
      map.set(row.topic_id, { row, computed: computeMasteryLevel(row) });
    }
    return map;
  }, [mastery]);

  const goalCards = useMemo(
    () =>
      goals.map((goal) => ({
        ...goal,
        subjectCount: subjects.filter((subject) => subject.goal_id === goal.id).length,
        topicCount: topics.filter((topic) => topic.goal_id === goal.id).length,
      })),
    [goals, subjects, topics],
  );

  const nonArchived = goalCards.filter((goal) => goal.status !== "archived");
  const defaultGoals = nonArchived.length > 0 ? nonArchived : goalCards;
  const shownGoals = requestedGoal
    ? goalCards.filter((goal) => goal.id === requestedGoal)
    : defaultGoals;

  return (
    <div>
      <PageHeader
        eyebrow="Plan"
        title="Subjects & Topics"
        description="See completion and mastery for every topic across your goals. Open a goal to add, edit or remove subjects and topics."
        actions={
          <Link href="/goals" className={buttonClass({ variant: "secondary", size: "sm" })}>
            Manage goals
          </Link>
        }
      />

      {goalCards.length === 0 ? (
        <EmptyState
          icon={Target}
          title="No goals yet"
          description="Subjects and topics live inside a goal. Create a goal first."
        >
          <Link href="/goals" className={buttonClass({ size: "sm" })}>
            Create a goal
          </Link>
        </EmptyState>
      ) : (
        <>
          <div className="mb-6 flex flex-wrap gap-1.5" role="navigation" aria-label="Filter by goal">
            <Link
              href="/subjects"
              aria-current={!requestedGoal ? "page" : undefined}
              className={cn(
                "inline-flex h-9 max-w-full items-center rounded-lg border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                !requestedGoal
                  ? "border-accent/40 bg-accent/10 text-accent"
                  : "border-line bg-panel/60 text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              All goals
            </Link>
            {goalCards.map((goal) => {
              const active = goal.id === requestedGoal;
              return (
                <Link
                  key={goal.id}
                  href={`/subjects?goal=${goal.id}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex h-9 max-w-[16rem] items-center gap-2 rounded-lg border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                    active
                      ? "border-accent/40 bg-accent/10 text-accent"
                      : "border-line bg-panel/60 text-ink-muted hover:border-line-strong hover:text-ink",
                  )}
                >
                  <span className="truncate">{goal.title}</span>
                </Link>
              );
            })}
          </div>

          {shownGoals.length === 0 ? (
            <EmptyState
              icon={Target}
              title="Goal not found"
              description="This goal does not exist or is not yours to view."
            >
              <Link href="/subjects" className={buttonClass({ variant: "secondary", size: "sm" })}>
                Show all goals
              </Link>
            </EmptyState>
          ) : (
            <div className="space-y-8">
              {shownGoals.map((goal) => {
                const subjectViews = buildSubjectViews({ subjects, topics, tasks }, goal.id, today);
                return (
                  <section key={goal.id} aria-label={`Subjects for ${goal.title}`}>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold tracking-tight text-ink">
                            <Link
                              href={`/goals/${goal.id}`}
                              className="hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                            >
                              {goal.title}
                            </Link>
                          </h2>
                          <Badge variant={STATUS_BADGE[goal.status] ?? "neutral"}>
                            {GOAL_STATUS_LABELS[goal.status] ?? goal.status}
                          </Badge>
                          <span className="text-xs text-ink-faint">
                            {goal.subjectCount} {goal.subjectCount === 1 ? "subject" : "subjects"} ·{" "}
                            {goal.topicCount} {goal.topicCount === 1 ? "topic" : "topics"}
                          </span>
                        </div>
                      </div>
                      <Link
                        href={`/goals/${goal.id}`}
                        className={buttonClass({ variant: "secondary", size: "sm" })}
                      >
                        Manage in goal
                      </Link>
                    </div>

                    {subjectViews.length === 0 ? (
                      <Card>
                        <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                          <p className="text-sm text-ink-muted">No subjects yet for this goal.</p>
                          <Link
                            href={`/goals/${goal.id}`}
                            className={buttonClass({ variant: "secondary", size: "sm" })}
                          >
                            Add subjects and topics
                          </Link>
                        </CardContent>
                      </Card>
                    ) : (
                      <div className="grid gap-4 xl:grid-cols-2">
                        {subjectViews.map((subject) => {
                          const entries = subject.topics.map((topic) => ({
                            is_complete: topic.is_complete,
                            level: (masteryByTopic.get(topic.id) ?? EMPTY_MASTERY).computed.level,
                          }));
                          const summary = summarizeMastery(entries);
                          return (
                            <Card key={subject.id}>
                              <CardHeader className="flex-row items-start justify-between gap-3">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                                      style={{
                                        backgroundColor: subject.color || "var(--color-accent)",
                                      }}
                                      aria-hidden="true"
                                    />
                                    <h3 className="truncate text-sm font-semibold text-ink">
                                      {subject.name}
                                    </h3>
                                  </div>
                                  <CardDescription className="mt-1">
                                    {summary.total === 0
                                      ? "No topics in this subject yet."
                                      : `${summary.completed} of ${summary.total} topics complete. ${summary.strong} strong, ${summary.weak} need revision.`}
                                  </CardDescription>
                                </div>
                                <Badge variant="accent">{summary.completionPercentage}%</Badge>
                              </CardHeader>
                              <CardContent className="space-y-4">
                                <Progress
                                  value={summary.completionPercentage}
                                  label={`${subject.name} completion`}
                                />
                                {summary.total > 0 ? (
                                  <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                    {[
                                      { label: "Total", value: summary.total },
                                      { label: "Completed", value: summary.completed },
                                      { label: "Pending", value: summary.pending },
                                      { label: "Strong", value: summary.strong },
                                      { label: "Weak", value: summary.weak },
                                    ].map((tile) => (
                                      <div
                                        key={tile.label}
                                        className="rounded-lg border border-line bg-panel-2/40 px-2.5 py-2"
                                      >
                                        <dt className="text-[11px] text-ink-faint">{tile.label}</dt>
                                        <dd className="mt-0.5 text-sm font-semibold text-ink">
                                          {tile.value}
                                        </dd>
                                      </div>
                                    ))}
                                  </dl>
                                ) : null}

                                {subject.topics.length === 0 ? (
                                  <p className="flex items-center gap-2 text-xs text-ink-faint">
                                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                                    Open the goal to add topics to this subject.
                                  </p>
                                ) : (
                                  <ul className="space-y-2">
                                    {subject.topics.map((topic) => {
                                      const entry = masteryByTopic.get(topic.id) ?? EMPTY_MASTERY;
                                      const line = masteryLine(topic, entry);
                                      return (
                                        <li
                                          key={topic.id}
                                          className="flex flex-wrap items-start justify-between gap-2 rounded-lg border border-line bg-panel-2/30 px-3 py-2"
                                        >
                                          <div className="min-w-0 flex-1 basis-48">
                                            <div className="flex flex-wrap items-center gap-1.5">
                                              <span className="text-sm text-ink">{topic.name}</span>
                                              {topic.is_complete ? (
                                                <Badge variant="success">Complete</Badge>
                                              ) : (
                                                <Badge variant="neutral">Pending</Badge>
                                              )}
                                              <Badge
                                                variant={
                                                  MASTERY_BADGE[entry.computed.level] ?? "neutral"
                                                }
                                              >
                                                {MASTERY_LABELS[entry.computed.level]}
                                              </Badge>
                                            </div>
                                            <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                                              {line || "No mastery data yet."}
                                            </p>
                                            {entry.row?.notes ? (
                                              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                                                {entry.row.notes}
                                              </p>
                                            ) : null}
                                          </div>
                                          <Button
                                            variant="secondary"
                                            size="sm"
                                            onClick={() =>
                                              setModalTopic({ ...topic, mastery: entry.row })
                                            }
                                            aria-label={`Update mastery for ${topic.name}`}
                                          >
                                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                                            Update mastery
                                          </Button>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </CardContent>
                            </Card>
                          );
                        })}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}

      {modalTopic ? (
        <MasteryModal
          open
          topic={modalTopic}
          onClose={() => setModalTopic(null)}
          onSaved={() => router.refresh()}
        />
      ) : null}
    </div>
  );
}
