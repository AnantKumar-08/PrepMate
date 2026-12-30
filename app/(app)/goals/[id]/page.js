import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CalendarDays, Sparkles } from "lucide-react";
import GoalDetailHeader from "@/components/goals/goal-detail-header";
import SubjectManager from "@/components/goals/subject-manager";
import Badge from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import ErrorState from "@/components/ui/error-state";
import Progress from "@/components/ui/progress";
import { buttonClass } from "@/components/ui/button";
import { createClient, getClaims } from "@/lib/supabase/server";
import { isUuid } from "@/lib/validation/common";
import { loadGoalDetail } from "@/lib/data/study";
import { buildSubjectViews } from "@/lib/goals/view";
import { calculateProgress, progressBasisText } from "@/lib/progress";
import {
  computeTimeline,
  formatDayCount,
  formatDisplayDate,
  timelineStatusText,
  todayString,
} from "@/lib/goals/duration";
import { decorateTasks } from "@/lib/planner/tasks";
import {
  PRIORITY_BADGE,
  PRIORITY_LABELS,
  PRIORITY_RANK,
  TASK_TYPE_BADGE,
  TASK_TYPE_LABELS,
  formatMinutes,
} from "@/lib/planner/constants";

export const metadata = { title: "Goal details" };

export default async function GoalDetailPage({ params }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadGoalDetail(supabase, claims.sub, id);
  if (error) {
    return (
      <ErrorState
        title="Could not load this goal"
        description="Check that the SQL migrations have been run, then try again."
      />
    );
  }
  if (!data) notFound();

  const { goal, subjects, topics, tasks, syllabus, proposals = [] } = data;
  const latestProposal = proposals.find((item) => item.status === "proposed") ?? null;
  const approvedPlans = proposals.filter((item) => item.status === "approved");
  const today = todayString();
  const progress = calculateProgress({ topics, tasks, today });
  const timeline = computeTimeline(goal, today);
  const subjectViews = buildSubjectViews({ subjects, topics, tasks }, goal.id, today);

  const decorated = decorateTasks(tasks, { goals: [goal], subjects, topics }, today);
  const pendingTasks = decorated
    .filter((task) => !task.is_completed)
    .sort((a, b) => {
      if (a.is_missed !== b.is_missed) return a.is_missed ? -1 : 1;
      if (a.scheduled_date !== b.scheduled_date) {
        return a.scheduled_date < b.scheduled_date ? -1 : 1;
      }
      return (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
    });
  const previewTasks = pendingTasks.slice(0, 8);

  const timelineTiles = timeline
    ? [
        {
          label: "Total duration",
          value: timeline.hasDeadline ? formatDayCount(timeline.totalDays) : "No fixed deadline",
        },
        { label: "Elapsed time", value: formatDayCount(timeline.elapsedDays) },
        {
          label: "Remaining time",
          value: timeline.hasDeadline ? formatDayCount(timeline.remainingDays) : "Open ended",
        },
        {
          label: "Days remaining",
          value: !timeline.hasDeadline
            ? "Not set"
            : timeline.isOverdue
              ? `Overdue by ${formatDayCount(Math.abs(timeline.daysRemaining))}`
              : formatDayCount(timeline.daysRemaining),
        },
      ]
    : [];

  return (
    <div>
      <GoalDetailHeader goal={goal} today={today} syllabus={syllabus} />

      <div className="mb-6 grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Goal progress</CardTitle>
            <CardDescription>{progressBasisText(progress)}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-end justify-between gap-4">
              <p className="text-4xl font-semibold tracking-tight text-ink">
                {progress.percentage}%
              </p>
              <div className="text-right text-xs leading-relaxed text-ink-faint">
                <p>Target completion: {goal.target_completion_percentage ?? 100}%</p>
                <p className="mt-0.5">
                  {progress.completedTaskCount} of {progress.taskCount} tasks complete
                  {progress.missedTaskCount > 0 ? ` · ${progress.missedTaskCount} missed` : ""}
                </p>
              </div>
            </div>
            <Progress
              value={progress.percentage}
              className="mt-3 h-2.5"
              label="Goal progress"
            />
            <p className="mt-3 text-xs leading-relaxed text-ink-faint">
              {progress.basis === "topics"
                ? "Each topic counts once, even when several linked tasks are completed. Tasks linked to a topic are not counted again."
                : "Progress uses tasks while this goal has no topics. Add topics inside a subject to switch progress to topic coverage."}
            </p>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Timeline</CardTitle>
            <CardDescription>{timelineStatusText(timeline)}</CardDescription>
          </CardHeader>
          <CardContent>
            <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-ink-faint">Start date</dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {formatDisplayDate(goal.start_date, "d MMM yyyy")}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-ink-faint">Deadline</dt>
                <dd className="mt-0.5 font-medium text-ink">
                  {goal.deadline ? formatDisplayDate(goal.deadline, "d MMM yyyy") : "No fixed deadline"}
                </dd>
              </div>
              {timelineTiles.map((tile) => (
                <div key={tile.label}>
                  <dt className="text-xs text-ink-faint">{tile.label}</dt>
                  <dd className="mt-0.5 font-medium text-ink">{tile.value}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>

      <div className="space-y-6">
        <Card>
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
                Study plan
              </CardTitle>
              <CardDescription>
                {latestProposal
                  ? "A draft proposal is waiting for your review. It is not in your planner until you approve it."
                  : topics.length === 0
                    ? "Add subjects and topics to this goal first. A study plan needs topics to schedule."
                    : "Build a day-wise study plan from this goal's topics. PrepTrack checks your time first. You review and approve the proposal before any task is saved."}
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              {latestProposal ? (
                <Link
                  href={`/planner/plan/${latestProposal.id}`}
                  className={buttonClass({ variant: "primary", size: "sm" })}
                >
                  Review proposal
                </Link>
              ) : null}
              {topics.length > 0 ? (
                <Link
                  href={`/planner/plan?goal=${goal.id}`}
                  className={buttonClass({
                    variant: latestProposal ? "secondary" : "primary",
                    size: "sm",
                  })}
                >
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  {latestProposal ? "New plan" : "Generate study plan"}
                </Link>
              ) : null}
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            {latestProposal ? (
              <p className="rounded-lg border border-warn/30 bg-warn/[0.06] px-3.5 py-2.5 text-xs leading-relaxed text-amber-100">
                Draft from {formatDisplayDate(String(latestProposal.created_at).slice(0, 10), "d MMM yyyy")}
                {latestProposal.total_estimated_minutes
                  ? ` · about ${formatMinutes(latestProposal.total_estimated_minutes)} planned`
                  : ""}
                . Not saved to your planner yet.
              </p>
            ) : null}
            {approvedPlans.length > 0 ? (
              <div>
                <p className="text-xs font-medium text-ink">Approved plans</p>
                <ul className="mt-1.5 flex flex-col gap-1">
                  {approvedPlans.map((item) => (
                    <li
                      key={item.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line bg-panel-2/30 px-3 py-2 text-xs text-ink-muted"
                    >
                      <span>
                        Approved{" "}
                        {formatDisplayDate(
                          String(item.approved_at || item.created_at).slice(0, 10),
                          "d MMM yyyy",
                        )}
                        {item.total_estimated_minutes
                          ? ` · about ${formatMinutes(item.total_estimated_minutes)} planned`
                          : ""}
                      </span>
                      <Link
                        href={`/planner/plan/${item.id}`}
                        className="font-medium text-accent underline-offset-4 hover:underline"
                      >
                        View plan
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </CardContent>
        </Card>

        <SubjectManager goalId={goal.id} subjects={subjectViews} />

        <Card>
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle>Tasks for this goal</CardTitle>
              <CardDescription>
                {progress.taskCount === 0
                  ? "No tasks yet. Open the planner to add tasks for this goal."
                  : `${progress.completedTaskCount} of ${progress.taskCount} tasks complete${
                      progress.missedTaskCount > 0
                        ? `, ${progress.missedTaskCount} missed`
                        : ""
                    }. Pending tasks are listed first.`}
              </CardDescription>
            </div>
            <Link
              href="/planner?view=day"
              className={buttonClass({ variant: "primary", size: "sm" })}
            >
              Open planner
            </Link>
          </CardHeader>
          <CardContent>
            {previewTasks.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title={
                  progress.taskCount === 0
                    ? "No tasks for this goal yet"
                    : "All tasks for this goal are complete"
                }
                description={
                  progress.taskCount === 0
                    ? "Create a task in the planner and link it to this goal, a subject and a topic."
                    : "Completed tasks stay in the planner list as history."
                }
                className="py-8"
              />
            ) : (
              <ul className="divide-y divide-line rounded-lg border border-line">
                {previewTasks.map((task) => (
                  <li
                    key={task.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1 basis-56">
                      <p className="truncate text-sm font-medium text-ink">{task.title}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-faint">
                        <span>{formatDisplayDate(task.scheduled_date, "EEE, d MMM")}</span>
                        <span>{formatMinutes(task.estimated_minutes)}</span>
                        {task.subject_name ? (
                          <span>
                            {task.subject_name}
                            {task.topic_name
                              ? ` · ${task.chapter_name ? `${task.chapter_name} / ` : ""}${task.topic_name}`
                              : ""}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {task.is_missed ? <Badge variant="danger">Missed</Badge> : null}
                      <Badge variant={PRIORITY_BADGE[task.priority] ?? "neutral"}>
                        {PRIORITY_LABELS[task.priority] ?? task.priority}
                      </Badge>
                      <Badge variant={TASK_TYPE_BADGE[task.task_type] ?? "neutral"}>
                        {TASK_TYPE_LABELS[task.task_type] ?? task.task_type}
                      </Badge>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {pendingTasks.length > previewTasks.length ? (
              <p className="mt-3 text-xs text-ink-faint">
                Showing {previewTasks.length} of {pendingTasks.length} pending tasks. Open the
                planner to see all of them.
              </p>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
