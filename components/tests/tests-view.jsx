"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { Pencil, Plus, Trash2, ClipboardList } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import EmptyState from "@/components/ui/empty-state";
import Field from "@/components/ui/field";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { deleteTest } from "@/app/actions/tests";
import { formatDisplayDate } from "@/lib/goals/duration";
import {
  computeTestMetrics,
  computeTestStats,
  filterTests,
  formatMinutes,
  resolveDateRange,
} from "@/lib/tests/analytics";
import {
  DATE_RANGE_OPTIONS,
  TEST_CATEGORIES,
  TEST_CATEGORY_BADGE,
  TEST_CATEGORY_LABELS,
} from "@/lib/tests/constants";
import TestFormModal from "@/components/tests/test-form-modal";

const TestCharts = dynamic(() => import("@/components/tests/test-charts"), {
  ssr: false,
  loading: () => (
    <div
      className="mb-6 h-64 animate-pulse rounded-xl border border-line bg-panel/40"
      aria-hidden="true"
    />
  ),
});

function StatTile({ label, value, hint }) {
  return (
    <div className="rounded-xl border border-line bg-panel/60 px-4 py-3">
      <p className="text-[11px] uppercase tracking-wide text-ink-faint">{label}</p>
      <p className="mt-1 text-xl font-semibold tracking-tight text-ink">{value}</p>
      {hint ? <p className="mt-0.5 truncate text-[11px] text-ink-faint">{hint}</p> : null}
    </div>
  );
}

function TestsView({
  tests = [],
  scores = [],
  goals = [],
  subjects = [],
  today,
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [range, setRange] = useState("all");
  const [category, setCategory] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [modal, setModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletePending, setDeletePending] = useState(false);

  const subjectById = useMemo(
    () => new Map(subjects.map((subject) => [subject.id, subject])),
    [subjects],
  );
  const goalById = useMemo(() => new Map(goals.map((goal) => [goal.id, goal])), [goals]);
  const scoresByTest = useMemo(() => {
    const map = new Map();
    for (const row of scores) {
      if (!map.has(row.mock_test_id)) map.set(row.mock_test_id, []);
      map.get(row.mock_test_id).push(row);
    }
    return map;
  }, [scores]);

  const { from, to } = resolveDateRange(range, today);
  const filtered = useMemo(
    () => filterTests(tests, scores, { from, to, subjectId, category }),
    [tests, scores, from, to, subjectId, category],
  );

  const stats = useMemo(() => computeTestStats(filtered), [filtered]);

  const hasFilters = range !== "all" || category !== "" || subjectId !== "";

  function clearFilters() {
    setRange("all");
    setCategory("");
    setSubjectId("");
  }

  function subjectLabel(test) {
    if (test.subject_name) return test.subject_name;
    if (test.subject_id) return subjectById.get(test.subject_id)?.name ?? "";
    return "";
  }

  async function confirmDelete() {
    if (!deleteTarget || deletePending) return;
    setDeletePending(true);
    try {
      const result = await deleteTest({ id: deleteTarget.id });
      if (!result?.ok) {
        toast.error("Could not delete the test", result?.message || "Try again.");
        return;
      }
      toast.success(result.message || "Test deleted.");
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("Could not delete the test", "Try again in a moment.");
    } finally {
      setDeletePending(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Performance"
        title="Mock Tests"
        description="Record every mock test, see calculated score, accuracy and attempt rate, and follow your trends over time."
        actions={
          <Button onClick={() => setModal({ test: null })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            New test
          </Button>
        }
      />

      {tests.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No mock tests yet"
          description="Record a test to see score trends, accuracy, subject performance and best or lowest results here. Charts stay empty until real tests are saved."
        >
          <Button onClick={() => setModal({ test: null })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Record first test
          </Button>
        </EmptyState>
      ) : (
        <>
          <Card className="mb-5">
            <CardContent className="grid gap-3 py-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Date range" htmlFor="tests-range">
                <Select
                  id="tests-range"
                  value={range}
                  onChange={(event) => setRange(event.target.value)}
                >
                  {DATE_RANGE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Category" htmlFor="tests-category">
                <Select
                  id="tests-category"
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  <option value="">All categories</option>
                  {TEST_CATEGORIES.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Subject" htmlFor="tests-subject">
                <Select
                  id="tests-subject"
                  value={subjectId}
                  onChange={(event) => setSubjectId(event.target.value)}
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
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={clearFilters}
                  disabled={!hasFilters}
                >
                  Clear filters
                </Button>
              </div>
            </CardContent>
          </Card>

          <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            <StatTile
              label="Tests"
              value={`${filtered.length} / ${tests.length}`}
            />
            <StatTile
              label="Average score"
              value={
                stats.averageScore != null
                  ? `${Math.round(stats.averageScore)}%`
                  : "—"
              }
            />
            <StatTile
              label="Average accuracy"
              value={
                stats.averageAccuracy != null
                  ? `${Math.round(stats.averageAccuracy)}%`
                  : "—"
              }
            />
            <StatTile
              label="Average attempt rate"
              value={
                stats.averageAttemptRate != null
                  ? `${Math.round(stats.averageAttemptRate)}%`
                  : "—"
              }
            />
            <StatTile
              label="Best score"
              value={
                stats.best
                  ? `${Math.round(
                      (stats.best.obtained_marks / stats.best.total_marks) * 100
                    )}%`
                  : "—"
              }
              hint={
                stats.best
                  ? `${stats.best.name} · ${formatDisplayDate(
                      stats.best.test_date,
                      "d MMM yy"
                    )}`
                  : "No scored tests"
              }
            />
            <StatTile
              label="Lowest score"
              value={
                stats.lowest
                  ? `${Math.round(
                      (stats.lowest.obtained_marks / stats.lowest.total_marks) * 100
                    )}%`
                  : "—"
              }
              hint={
                stats.lowest
                  ? `${stats.lowest.name} · ${formatDisplayDate(
                      stats.lowest.test_date,
                      "d MMM yy"
                    )}`
                  : "No scored tests"
              }
            />
          </div>

          {filtered.length > 0 ? <TestCharts tests={filtered} scores={scores} /> : null}

          <section aria-label="Test records">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight text-ink">
                Test records
              </h2>
              <span className="text-xs text-ink-faint">
                Showing {filtered.length} of {tests.length}{" "}
                {tests.length === 1 ? "test" : "tests"}
              </span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title="No tests match these filters"
                description="Change the date range, category or subject, or clear the filters."
              >
                <Button variant="secondary" size="sm" onClick={clearFilters}>
                  Clear filters
                </Button>
              </EmptyState>
            ) : (
              <ul className="space-y-3">
                {filtered.map((test) => {
                  const breakdown = scoresByTest.get(test.id) ?? [];
                  const metrics = computeTestMetrics(test);
                  const subject = subjectLabel(test);
                  const goal = test.goal_id
                    ? goalById.get(test.goal_id)?.title
                    : "";
                  return (
                    <li
                      key={test.id}
                      className="rounded-xl border border-line bg-panel/60 p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 basis-60">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-sm font-semibold text-ink">
                              {test.name}
                            </h3>
                            <Badge
                              variant={TEST_CATEGORY_BADGE[test.category] ?? "neutral"}
                            >
                              {TEST_CATEGORY_LABELS[test.category] ?? test.category}
                            </Badge>
                          </div>
                          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink-faint">
                            <span>
                              {formatDisplayDate(test.test_date, "d MMM yyyy")}
                            </span>
                            {subject ? <span>{subject}</span> : null}
                            {goal ? <span>{goal}</span> : null}
                            {test.time_taken_minutes != null ? (
                              <span>{formatMinutes(test.time_taken_minutes)}</span>
                            ) : null}
                            {test.rank != null ? <span>Rank {test.rank}</span> : null}
                            {test.percentile != null ? (
                              <span>{test.percentile} percentile</span>
                            ) : null}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label={`Edit ${test.name}`}
                            title="Edit test"
                            onClick={() => setModal({ test })}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label={`Delete ${test.name}`}
                            title="Delete test"
                            onClick={() => setDeleteTarget(test)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>

                      <dl className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                        {[
                          {
                            label: "Score",
                            value:
                              metrics.scorePercentage != null
                                ? `${Math.round(metrics.scorePercentage)}%`
                                : "—",
                          },
                          {
                            label: "Accuracy",
                            value:
                              metrics.accuracyPercentage != null
                                ? `${Math.round(metrics.accuracyPercentage)}%`
                                : "—",
                          },
                          {
                            label: "Attempt rate",
                            value:
                              metrics.attemptRatePercentage != null
                                ? `${Math.round(metrics.attemptRatePercentage)}%`
                                : "—",
                          },
                          {
                            label: "Correct %",
                            value:
                              metrics.correctPercentage != null
                                ? `${Math.round(metrics.correctPercentage)}%`
                                : "—",
                          },
                          {
                            label: "Marks",
                            value: `${test.obtained_marks} / ${test.total_marks}`,
                          },
                          {
                            label: "Marks lost",
                            value: String(metrics.marksLost),
                          },
                        ].map((item) => (
                          <div
                            key={item.label}
                            className="rounded-lg border border-line bg-panel-2/40 px-2.5 py-2"
                          >
                            <dt className="text-[11px] text-ink-faint">
                              {item.label}
                            </dt>
                            <dd className="mt-0.5 text-sm font-semibold text-ink">
                              {item.value}
                            </dd>
                          </div>
                        ))}
                      </dl>

                      {breakdown.length > 0 ? (
                        <div className="mt-3">
                          <p className="text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                            Subject breakdown
                          </p>
                          <ul className="mt-1.5 flex flex-wrap gap-1.5">
                            {breakdown.map((row) => {
                              const total = +row.total_marks || 0;
                              const obtained = +row.obtained_marks || 0;
                              const percent =
                                total > 0
                                  ? Math.round((obtained / total) * 1000) / 10
                                  : null;
                              return (
                                <li
                                  key={row.id}
                                  className="rounded-md border border-line bg-panel-2/40 px-2 py-1 text-xs text-ink-muted"
                                >
                                  <span className="text-ink">
                                    {row.subject_name}
                                  </span>{" "}
                                  {obtained}/{total}
                                  {percent != null ? ` (${percent}%)` : ""}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ) : null}

                      {test.source || test.remarks ? (
                        <div className="mt-3 space-y-1 border-t border-line pt-3 text-xs leading-relaxed text-ink-muted">
                          {test.source ? <p>Source: {test.source}</p> : null}
                          {test.remarks ? (
                            <p className="whitespace-pre-line">{test.remarks}</p>
                          ) : null}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <p className="mt-5 text-xs leading-relaxed text-ink-faint">
            Score % is obtained marks divided by total marks. Accuracy % is
            correct answers divided by attempted questions. Attempt rate is
            attempted questions divided by all questions. All values come from
            the tests saved above.
          </p>
        </>
      )}

      {modal ? (
        <TestFormModal
          open
          onClose={() => setModal(null)}
          test={modal.test}
          today={today}
          goals={goals}
          subjects={subjects}
          scores={scores}
          onSaved={() => router.refresh()}
        />
      ) : null}

      <ConfirmDialog
        open={deleteTarget != null}
        onClose={() => (deletePending ? null : setDeleteTarget(null))}
        onConfirm={confirmDelete}
        loading={deletePending}
        title={deleteTarget?.name ? `Delete "${deleteTarget.name}"?` : "Delete test?"}
        description="This removes the test and its subject breakdown from your records. This cannot be undone."
        confirmLabel="Delete test"
      />
    </div>
  );
}

export default TestsView;
