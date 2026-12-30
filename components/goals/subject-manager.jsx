"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle, Pencil, Plus, Trash2 } from "lucide-react";
import Button from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import Progress from "@/components/ui/progress";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import SubjectFormModal from "@/components/goals/subject-form-modal";
import TopicFormModal from "@/components/goals/topic-form-modal";
import { deleteSubject, deleteTopic } from "@/app/actions/subjects";

const iconButtonClass =
  "rounded-md p-1.5 text-ink-faint transition-colors hover:bg-panel-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50";
const dangerIconClass =
  "rounded-md p-1.5 text-ink-faint transition-colors hover:bg-bad/10 hover:text-bad focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50";

export default function SubjectManager({ goalId, subjects }) {
  const router = useRouter();
  const { toast } = useToast();
  const [subjectModal, setSubjectModal] = useState(null);
  const [topicModal, setTopicModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [pending, startTransition] = useTransition();

  function confirmDelete() {
    if (!deleteTarget || pending) return;
    startTransition(async () => {
      try {
        const result =
          deleteTarget.type === "subject"
            ? await deleteSubject({ id: deleteTarget.id })
            : await deleteTopic({ id: deleteTarget.id });
        if (!result?.ok) {
          toast.error("Could not delete", result?.message || "Try again.");
          return;
        }
        toast.success(result.message || "Deleted.");
        setDeleteTarget(null);
        router.refresh();
      } catch {
        toast.error("Could not delete", "Try again in a moment.");
      }
    });
  }

  const deleteTitle =
    deleteTarget?.type === "subject"
      ? `Delete subject "${deleteTarget.name}"?`
      : deleteTarget
        ? `Delete topic "${deleteTarget.name}"?`
        : "Delete item?";

  const deleteDescription =
    deleteTarget?.type === "subject"
      ? "This deletes the subject and all of its topics. Tasks stay in the planner but lose their subject and topic link."
      : "This deletes the topic. Tasks stay in the planner but lose the topic link, so its completion is no longer counted through this topic.";

  return (
    <Card>
      <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle>Subjects and topics</CardTitle>
          <CardDescription>
            Break this goal into subjects and topics. A topic becomes complete when at least one
            linked task is completed.
          </CardDescription>
        </div>
        <Button size="sm" onClick={() => setSubjectModal({ mode: "create" })}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add subject
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {subjects.length === 0 ? (
          <EmptyState
            icon={null}
            title="No subjects yet"
            description="Add a subject first, then add topics inside it. Goal progress uses topics once they exist; until then it uses tasks."
            className="py-8"
          >
            <Button size="sm" variant="secondary" onClick={() => setSubjectModal({ mode: "create" })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Add subject
            </Button>
          </EmptyState>
        ) : (
          subjects.map((subject) => (
            <div key={subject.id} className="overflow-hidden rounded-xl border border-line bg-panel/50">
              <div className="flex flex-wrap items-start justify-between gap-3 px-4 pt-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: subject.color || "var(--color-accent)" }}
                      aria-hidden="true"
                    />
                    <h3 className="text-sm font-semibold text-ink">{subject.name}</h3>
                    <span className="text-xs text-ink-faint">
                      {subject.progress.completed} of {subject.progress.total} topics complete
                    </span>
                  </div>
                  <div className="mt-2 flex items-center gap-2">
                    <Progress
                      value={subject.progress.percentage}
                      className="w-40 max-w-full"
                      label={`${subject.name} progress`}
                    />
                    <span className="text-xs font-medium text-ink-muted">
                      {subject.progress.percentage}%
                    </span>
                  </div>
                  {subject.progress.basis === "tasks" ? (
                    <p className="mt-1 text-xs text-ink-faint">
                      No topics yet. Progress uses {subject.progress.completed} of{" "}
                      {subject.progress.total} linked tasks.
                    </p>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => setTopicModal({ mode: "create", subject })}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    Topic
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSubjectModal({ mode: "edit", subject })}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-bad hover:bg-bad/10 hover:text-rose-300"
                    onClick={() =>
                      setDeleteTarget({ type: "subject", id: subject.id, name: subject.name })
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Delete
                  </Button>
                </div>
              </div>

              {subject.topics.length === 0 ? (
                <p className="px-4 py-4 text-sm text-ink-faint">
                  No topics yet. Add a topic to track coverage.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-line border-t border-line">
                  {subject.topics.map((topic) => (
                    <li
                      key={topic.id}
                      className="flex items-start justify-between gap-3 px-4 py-2.5"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        {topic.is_complete ? (
                          <CheckCircle2
                            className="mt-0.5 h-4 w-4 shrink-0 text-ok"
                            aria-hidden="true"
                          />
                        ) : (
                          <Circle
                            className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint"
                            aria-hidden="true"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="text-sm text-ink">{topic.name}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-faint">
                            <span className={topic.is_complete ? "text-ok" : "text-ink-faint"}>
                              {topic.is_complete ? "Complete" : "Pending"}
                            </span>
                            {topic.chapter_name ? <span>{topic.chapter_name}</span> : null}
                            {topic.estimated_hours != null ? (
                              <span>{topic.estimated_hours} h estimated</span>
                            ) : null}
                            {topic.difficulty != null ? (
                              <span>Difficulty {topic.difficulty}/5</span>
                            ) : null}
                            {topic.importance != null ? (
                              <span>Importance {topic.importance}/5</span>
                            ) : null}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          aria-label={`Edit topic ${topic.name}`}
                          title="Edit topic"
                          onClick={() => setTopicModal({ mode: "edit", subject, topic })}
                          disabled={pending}
                          className={iconButtonClass}
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete topic ${topic.name}`}
                          title="Delete topic"
                          onClick={() =>
                            setDeleteTarget({ type: "topic", id: topic.id, name: topic.name })
                          }
                          disabled={pending}
                          className={dangerIconClass}
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))
        )}
      </CardContent>

      {subjectModal ? (
        <SubjectFormModal
          open
          onClose={() => setSubjectModal(null)}
          mode={subjectModal.mode}
          subject={subjectModal.subject ?? null}
          goalId={goalId}
          onSaved={() => router.refresh()}
        />
      ) : null}

      {topicModal ? (
        <TopicFormModal
          open
          onClose={() => setTopicModal(null)}
          mode={topicModal.mode}
          goalId={goalId}
          subject={topicModal.subject}
          topic={topicModal.topic ?? null}
          onSaved={() => router.refresh()}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (pending ? null : setDeleteTarget(null))}
        onConfirm={confirmDelete}
        loading={pending}
        title={deleteTitle}
        description={deleteDescription}
        confirmLabel={deleteTarget?.type === "subject" ? "Delete subject" : "Delete topic"}
      />
    </Card>
  );
}
