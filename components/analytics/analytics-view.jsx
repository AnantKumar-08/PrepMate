"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Activity, BarChart3, CheckCircle2, Clock, TrendingUp } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import AnalyticsCharts from "@/components/analytics/analytics-charts";
import { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import Progress from "@/components/ui/progress";
import { ANALYTICS_RANGES, buildAnalytics } from "@/lib/analytics/compute";
import { formatMinutes } from "@/lib/planner/constants";
import { formatDayCount } from "@/lib/goals/duration";

function StatCard({ icon: Icon, label, value, sub }) {
  return (
    <Card>
      <CardContent className="py-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium uppercase tracking-[0.12em] text-ink-faint">
            {label}
          </p>
          <Icon className="h-4 w-4 text-accent" aria-hidden="true" />
        </div>
        <p className="mt-1.5 text-2xl font-semibold tracking-tight text-ink">{value}</p>
        <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">{sub}</p>
      </CardContent>
    </Card>
  );
}

export default function AnalyticsView({ workspace, today }) {
  const [range, setRange] = useState("30");
  const analytics = useMemo(
    () => buildAnalytics(workspace, { range, today }),
    [workspace, range, today],
  );
  const { totals } = analytics;

  const stats = [
    {
      icon: Clock,
      label: "Study time",
      value: formatMinutes(totals.focusMinutes),
      sub: `${totals.focusSessions} focus ${totals.focusSessions === 1 ? "session" : "sessions"} in range`,
    },
    {
      icon: CheckCircle2,
      label: "Tasks completed",
      value: `${totals.tasksCompleted}`,
      sub:
        totals.tasksScheduled > 0
          ? `${totals.completionRate}% of ${totals.tasksScheduled} scheduled · ${totals.tasksMissed} missed`
          : "No tasks scheduled in range",
    },
    {
      icon: Activity,
      label: "Active days",
      value: `${totals.activeDays}`,
      sub: `of ${totals.rangeDays} ${totals.rangeDays === 1 ? "day" : "days"} · Current streak ${formatDayCount(totals.currentStreak)} · Longest ${formatDayCount(totals.longestStreak)}`,
    },
    {
      icon: TrendingUp,
      label: "Average mock score",
      value: totals.averageScore == null ? "No tests" : `${totals.averageScore}%`,
      sub:
        totals.testsTaken > 0
          ? `${totals.testsTaken} ${totals.testsTaken === 1 ? "test" : "tests"} in range${
              totals.averageAccuracy != null
                ? ` · Avg accuracy ${totals.averageAccuracy}%`
                : ""
            }`
          : "No mock tests in range",
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Analytics"
        title="Analytics"
        description="Study hours, task completion, consistency and exam trends from your real data."
      />

      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Date range">
          {ANALYTICS_RANGES.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setRange(option.value)}
              aria-pressed={range === option.value}
              className={`rounded-lg border px-3 py-2 text-sm transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                range === option.value
                  ? "border-accent/60 bg-panel/80 text-ink"
                  : "border-line bg-panel/60 text-ink-muted"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-ink-faint">
          Range: {analytics.range.label}. Active day = a day with a focus session or a completed
          task.
        </p>
      </div>

      {!analytics.hasAnyData ? (
        <EmptyState
          icon={BarChart3}
          title="No analytics yet"
          description="Complete a task, finish a focus block or add a mock test. Your charts will grow from your real records."
        >
          <Link href="/planner" className={buttonClass({ size: "sm" })}>
            Open planner
          </Link>
          <Link href="/focus" className={buttonClass({ variant: "secondary", size: "sm" })}>
            Start focus timer
          </Link>
          <Link href="/tests" className={buttonClass({ variant: "secondary", size: "sm" })}>
            Add mock test
          </Link>
        </EmptyState>
      ) : (
        <>
          <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {stats.map((stat) => (
              <StatCard key={stat.label} {...stat} />
            ))}
          </div>

          <AnalyticsCharts analytics={analytics} />

          {analytics.goalProgress.length > 0 ? (
            <Card className="mt-5">
              <CardHeader>
                <CardTitle>Goal progress</CardTitle>
                <CardDescription>
                  Progress from your topics and tasks, using the same formula as the dashboard.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ul className="grid gap-4 sm:grid-cols-2">
                  {analytics.goalProgress.map((goal) => (
                    <li key={goal.id}>
                      <div className="flex items-start justify-between gap-3">
                        <Link
                          href={`/goals/${goal.id}`}
                          className="truncate text-sm font-medium text-ink hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                        >
                          {goal.title}
                        </Link>
                        <span className="shrink-0 text-sm font-semibold text-ink">
                          {goal.percentage}%
                        </span>
                      </div>
                      <Progress
                        value={goal.percentage}
                        className="mt-2"
                        label={`${goal.title} progress`}
                      />
                      <p className="mt-1.5 text-xs text-ink-faint">
                        {goal.basis === "topics"
                          ? `${goal.completed} of ${goal.total} topics complete`
                          : goal.basis === "tasks"
                            ? `${goal.completed} of ${goal.total} tasks complete`
                            : "No topics or tasks yet"}
                      </p>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          <p className="mt-5 text-xs leading-relaxed text-ink-faint">
            Every number on this page is calculated from your saved tasks, focus sessions, mock
            tests, mastery rows and mistakes. Nothing is stored twice.
          </p>
        </>
      )}
    </div>
  );
}
