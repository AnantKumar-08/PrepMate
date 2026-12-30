"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { CheckCircle, MessageSquare, Pencil, Plus, Trash2 } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import EmptyState from "@/components/ui/empty-state";
import Field from "@/components/ui/field";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { deleteMistake, setMistakeResolved } from "@/app/actions/mistakes";
import { formatDisplayDate } from "@/lib/goals/duration";
import {
  MISTAKE_CATEGORIES,
  MISTAKE_CATEGORY_LABELS,
  MISTAKE_CATEGORY_BADGE,
} from "@/lib/mistakes/constants";

const MistakeFormModal = dynamic(() => import("@/components/mistakes/mistake-form-modal"), {
  ssr: false,
  loading: () => (
    <div className="mb-6 animate-pulse rounded-xl border border-line bg-panel/40" aria-hidden="true" />
  ),
});

function MistakesView({ mistakes = [], topics = [], subjects = [] }) {
  const router = useRouter();
  const { toast } = useToast();
  const [modal, setModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletePending, setDeletePending] = useState(false);
  const [toggleTarget, setToggleTarget] = useState(null);
  const [togglePending, setTogglePending] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [subjectFilter, setSubjectFilter] = useState("");
  const [tab, setTab] = useState("open");

  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const openCount = useMemo(() => mistakes.filter((m) => !m.is_resolved).length, [mistakes]);
  const resolvedCount = useMemo(() => mistakes.filter((m) => m.is_resolved).length, [mistakes]);

  const filtered = useMemo(() => {
    return mistakes.filter((m) => {
      if (tab === "open" && m.is_resolved) return false;
      if (tab === "resolved" && !m.is_resolved) return false;
      if (categoryFilter && m.mistake_category !== categoryFilter) return false;
      if (subjectFilter && m.subject_id !== subjectFilter) return false;
      return true;
    });
  }, [mistakes, tab, categoryFilter, subjectFilter]);

  function clearFilters() {
    setCategoryFilter("");
    setSubjectFilter("");
  }

  async function confirmDelete() {
    if (!deleteTarget || deletePending) return;
    setDeletePending(true);
    try {
      const result = await deleteMistake({ id: deleteTarget.id });
      if (!result?.ok) {
        toast.error("Could not delete mistake", result?.message || "Try again.");
        return;
      }
      toast.success(result.message || "Mistake deleted.");
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("Could not delete mistake", "Try again in a moment.");
    } finally {
      setDeletePending(false);
    }
  }

  async function confirmToggle() {
    if (!toggleTarget || togglePending) return;
    const resolved = !toggleTarget.is_resolved;
    setTogglePending(true);
    try {
      const result = await setMistakeResolved({ id: toggleTarget.id, resolved });
      if (!result?.ok) {
        toast.error("Could not update mistake", result?.message || "Try again.");
        return;
      }
      toast.success(result.message || (resolved ? "Mistake resolved." : "Mistake reopened."));
      setToggleTarget(null);
      router.refresh();
    } catch {
      toast.error("Could not update mistake", "Try again in a moment.");
    } finally {
      setTogglePending(false);
    }
  }

  const hasFilters = categoryFilter !== "" || subjectFilter !== "";

  return (
    <div>
      <PageHeader
        eyebrow="Mistake Book"
        title="Mistake Book"
        description="Keep the questions you got wrong so you can revisit them during revision."
        actions={
          <Button onClick={() => setModal({ mistake: null })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New mistake
          </Button>
        }
      />

      {mistakes.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No mistakes recorded yet"
          description="Add a mistake to start building your mistake book."
        >
          <Button onClick={() => setModal({ mistake: null })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Record first mistake
          </Button>
        </EmptyState>
      ) : (
        <>
          <Card className="mb-5">
            <CardContent className="grid gap-3 py-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="flex flex-wrap items-end gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab("open")}
                  aria-pressed={tab === "open"}
                  className={`rounded-lg border px-3 py-2 text-sm transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${tab === "open" ? "border-accent/60 bg-panel/80 text-ink" : "border-line bg-panel/60 text-ink-muted"}`}
                >
                  Open ({openCount})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("resolved")}
                  aria-pressed={tab === "resolved"}
                  className={`rounded-lg border px-3 py-2 text-sm transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${tab === "resolved" ? "border-accent/60 bg-panel/80 text-ink" : "border-line bg-panel/60 text-ink-muted"}`}
                >
                  Resolved ({resolvedCount})
                </button>
              </div>

              <Field label="Category" htmlFor="mistakes-category">
                <Select
                  id="mistakes-category"
                  value={categoryFilter}
                  onChange={(event) => setCategoryFilter(event.target.value)}
                >
                  <option value="">All categories</option>
                  {MISTAKE_CATEGORIES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </Select>
              </Field>

              <Field label="Subject" htmlFor="mistakes-subject">
                <Select
                  id="mistakes-subject"
                  value={subjectFilter}
                  onChange={(event) => setSubjectFilter(event.target.value)}
                >
                  <option value="">All subjects</option>
                  {subjects.map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </Select>
              </Field>

              <div className="flex items-end">
                <Button variant="secondary" size="sm" onClick={clearFilters} disabled={!hasFilters}>
                  Clear filters
                </Button>
              </div>
            </CardContent>
          </Card>

          <section aria-label="Mistake records">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight text-ink">Mistake records</h2>
              <span className="text-xs text-ink-faint">
                Showing {filtered.length} of {mistakes.length} mistake{mistakes.length === 1 ? "" : "s"}
              </span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                title="No mistakes match these filters"
                description={
                  hasFilters
                    ? "Change the category or subject, or clear the filters."
                    : "Switch tabs to see your mistakes."
                }
              >
                {hasFilters ? (
                  <Button variant="secondary" size="sm" onClick={clearFilters}>
                    Clear filters
                  </Button>
                ) : null}
              </EmptyState>
            ) : (
              <ul className="space-y-3">
                {filtered.map((mistake) => {
                  const topic = topicMap.get(mistake.topic_id);
                  const subject = subjectMap.get(mistake.subject_id);
                  const created = mistake.created_at
                    ? formatDisplayDate(String(mistake.created_at).slice(0, 10), "d MMM yyyy")
                    : "";

                  return (
                    <li key={mistake.id} className="rounded-xl border border-line bg-panel/60 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 basis-60">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-sm font-semibold text-ink">
                              {mistake.question || "Untitled mistake"}
                            </h3>
                            <Badge
                              variant={MISTAKE_CATEGORY_BADGE[mistake.mistake_category] ?? "neutral"}
                            >
                              {MISTAKE_CATEGORY_LABELS[mistake.mistake_category] ?? mistake.mistake_category}
                            </Badge>
                            {mistake.is_resolved ? (
                              <Badge variant="success">Resolved</Badge>
                            ) : (
                              <Badge variant="warning">Open</Badge>
                            )}
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-faint">
                            {created ? <span>{created}</span> : null}
                            {subject ? <span>{subject.name}</span> : null}
                            {topic ? <span>{topic.name}</span> : null}
                            {mistake.source ? <span>Source: {mistake.source}</span> : null}
                          </p>
                          {mistake.correct_explanation ? (
                            <p className="mt-1.5 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-ink-muted">
                              {mistake.correct_explanation}
                            </p>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label="Edit mistake"
                            title="Edit mistake"
                            onClick={() => setModal({ mistake })}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          {!mistake.is_resolved ? (
                            <Button
                              variant="secondary"
                              size="icon"
                              aria-label="Resolve mistake"
                              title="Resolve mistake"
                              onClick={() => setToggleTarget(mistake)}
                            >
                              <CheckCircle className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          ) : (
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => setToggleTarget(mistake)}
                            >
                              Reopen
                            </Button>
                          )}
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label="Delete mistake"
                            title="Delete mistake"
                            onClick={() => setDeleteTarget(mistake)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <p className="mt-5 text-xs leading-relaxed text-ink-faint">
            Mistakes feed into the revision center so you can revisit weak topics before the next
            test.
          </p>
        </>
      )}

      {modal ? (
        <MistakeFormModal
          open
          onClose={() => setModal(null)}
          mistake={modal.mistake}
          topics={topics}
          subjects={subjects}
          onSaved={() => router.refresh()}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(toggleTarget)}
        onClose={() => (togglePending ? null : setToggleTarget(null))}
        onConfirm={confirmToggle}
        loading={togglePending}
        tone="primary"
        title={
          toggleTarget?.is_resolved
            ? "Reopen this mistake?"
            : "Mark this mistake as resolved?"
        }
        description={
          toggleTarget?.is_resolved
            ? "The mistake moves back to the Open tab. You can resolve it again later."
            : "The mistake moves to the Resolved tab. You can reopen it later."
        }
        confirmLabel={toggleTarget?.is_resolved ? "Reopen mistake" : "Mark resolved"}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (deletePending ? null : setDeleteTarget(null))}
        onConfirm={confirmDelete}
        loading={deletePending}
        title="Delete this mistake?"
        description="This removes the mistake from your records. This cannot be undone."
        confirmLabel="Delete mistake"
      />
    </div>
  );
}

export default MistakesView;
