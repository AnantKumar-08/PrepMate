import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarDays, CheckCircle2, Circle, Target } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import ErrorState from "@/components/ui/error-state";
import Progress from "@/components/ui/progress";
import { buttonClass } from "@/components/ui/button";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadGoalsWorkspace } from "@/lib/data/study";
import { buildGoalCards } from "@/lib/goals/view";
import { decorateTasks, isTaskMissed, sortTasksForDay } from "@/lib/planner/tasks";
import {
  formatDisplayDate,
  timelineStatusText,
  todayString,
} from "@/lib/goals/duration";
import {
  PRIORITY_BADGE,
  PRIORITY_LABELS,
  TASK_TYPE_BADGE,
  TASK_TYPE_LABELS,
  formatMinutes,
} from "@/lib/planner/constants";
import { progressBasisText } from "@/lib/progress";
import { cn } from "@/lib/utils";

export const metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, onboarding_completed")
    .eq("id", claims.sub)
    .maybeSingle();

  const { data: workspace, error } = await loadGoalsWorkspace(supabase, claims.sub);

  const fullName = (profile?.full_name || claims.user_metadata?.full_name || "").trim();
  const firstName = fullName ? fullName.split(/\s+/)[0] : "";
  const today = todayString();

  const ws = workspace ?? { goals: [], subjects: [], topics: [], tasks: [] };
  const goalCards = buildGoalCards(ws, today);
  const activeGoals = goalCards.filter((goal) => goal.status === "active");

  const todayTasks = sortTasksForDay(
    decorateTasks(
      ws.tasks.filter((task) => task.scheduled_date === today),
      { goals: ws.goals, subjects: ws.subjects, topics: ws.topics },
      today,
    ),
  );
  const todayDone = todayTasks.filter((task) => task.is_completed).length;
  const todayMinutes = todayTasks.reduce(
    (sum, task) => sum + (Number(task.estimated_minutes) || 0),
    0,
  );

  const pendingCount = ws.tasks.filter((task) => !task.is_completed).length;
  const completedCount = ws.tasks.filter((task) => task.is_completed).length;
  const missedCount = ws.tasks.filter((task) => isTaskMissed(task, today)).length;

  const stats = [
    {
      label: "Active goals",
      value: activeGoals.length,
      sub: `${goalCards.length} ${goalCards.length === 1 ? "goal" : "goals"} in total`,
    },
    {
      label: "Today's tasks",
      value: todayTasks.length,
      sub: todayTasks.length > 0 ? `${todayDone} complete` : "None scheduled",
    },
    {
      label: "Pending tasks",
      value: pendingCount,
      sub: missedCount > 0 ? `${missedCount} missed` : "Nothing missed",
    },
    {
      label: "Completed tasks",
      value: completedCount,
      sub: "Across all goals",
    },
  ];

  return (
    <div>
      <PageHeader
        eyebrow="Overview"
        title={firstName ? `Welcome, ${firstName}` : "Welcome"}
        description="Your dashboard shows only real saved data. Nothing is filled in until you add it."
      />

      {profile && !profile.onboarding_completed ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-accent/25 bg-accent/[0.06] px-4 py-3.5">
          <p className="text-sm leading-relaxed text-cyan-50">
            Finish your study profile so upcoming plans can match your available time.
          </p>
          <Link href="/onboarding" className={buttonClass({ size: "sm" })}>
            Finish setup
          </Link>
        </div>
      ) : null}

      {error || !workspace ? (
        <ErrorState
          title="Could not load your dashboard"
          description="Check that the SQL migrations have been run, then try again."
        />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {stats.map((stat) => (
              <Card key={stat.label}>
                <CardContent className="py-4">
                  <p className="text-xs font-medium uppercase tracking-[0.12em] text-ink-faint">
                    {stat.label}
                  </p>
                  <p className="mt-1.5 text-2xl font-semibold tracking-tight text-ink">
                    {stat.value}
                  </p>
                  <p className="mt-0.5 text-xs text-ink-muted">{stat.sub}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle>Today&apos;s plan</CardTitle>
                  <CardDescription>
                    {todayTasks.length === 0
                      ? "Nothing scheduled for today."
                      : `${todayDone} of ${todayTasks.length} tasks complete · ${formatMinutes(todayMinutes)} planned`}
                  </CardDescription>
                </div>
                <Link
                  href="/planner?view=day"
                  className={buttonClass({ variant: "secondary", size: "sm" })}
                >
                  Open planner
                </Link>
              </CardHeader>
              <CardContent>
                {todayTasks.length === 0 ? (
                  <EmptyState
                    icon={CalendarDays}
                    title="No tasks scheduled for today"
                    description="Open the planner to add a task for today or another day."
                    className="py-8"
                  >
                    <Link href="/planner?view=day" className={buttonClass({ size: "sm" })}>
                      Open planner
                    </Link>
                  </EmptyState>
                ) : (
                  <ul className="divide-y divide-line rounded-lg border border-line">
                    {todayTasks.map((task) => (
                      <li key={task.id} className="flex items-start gap-3 px-3.5 py-3">
                        {task.is_completed ? (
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
                        <div className="min-w-0 flex-1">
                          <p
                            className={cn(
                              "text-sm font-medium text-ink",
                              task.is_completed && "text-ink-muted line-through",
                            )}
                          >
                            {task.title}
                          </p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-faint">
                            <span>{formatMinutes(task.estimated_minutes)}</span>
                            {task.goal_title ? <span>{task.goal_title}</span> : null}
                            {task.subject_name ? <span>{task.subject_name}</span> : null}
                          </p>
                        </div>
                        <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
                          <Badge variant={PRIORITY_BADGE[task.priority] ?? "neutral"}>
                            {PRIORITY_LABELS[task.priority] ?? task.priority}
                          </Badge>
                          <Badge variant={TASK_TYPE_BADGE[task.task_type] ?? "neutral"}>
                            {TASK_TYPE_LABELS[task.task_type] ?? task.task_type}
                          </Badge>
                          {task.is_completed ? <Badge variant="success">Complete</Badge> : null}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Active goals</CardTitle>
                  <CardDescription>Progress from your topics and tasks.</CardDescription>
                </div>
                <Link href="/goals" className={buttonClass({ variant: "ghost", size: "sm" })}>
                  View all
                </Link>
              </CardHeader>
              <CardContent>
                {activeGoals.length === 0 ? (
                  <EmptyState
                    icon={Target}
                    title="No active goals"
                    description="Create a goal to start tracking progress."
                    className="py-8"
                  >
                    <Link href="/goals" className={buttonClass({ size: "sm" })}>
                      Create a goal
                    </Link>
                  </EmptyState>
                ) : (
                  <ul className="space-y-4">
                    {activeGoals.slice(0, 5).map((goal) => (
                      <li key={goal.id}>
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <Link
                              href={`/goals/${goal.id}`}
                              className="block truncate text-sm font-medium text-ink hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                            >
                              {goal.title}
                            </Link>
                            <p className="mt-0.5 text-xs text-ink-faint">
                              {goal.timeline?.hasDeadline
                                ? `Deadline ${formatDisplayDate(goal.timeline.deadline, "d MMM yyyy")} · ${timelineStatusText(goal.timeline)}`
                                : timelineStatusText(goal.timeline)}
                            </p>
                          </div>
                          <span className="shrink-0 text-sm font-semibold text-ink">
                            {goal.progress.percentage}%
                          </span>
                        </div>
                        <Progress
                          value={goal.progress.percentage}
                          className="mt-2"
                          label={`${goal.title} progress`}
                        />
                        <p className="mt-1.5 text-xs leading-relaxed text-ink-faint">
                          {progressBasisText(goal.progress)}
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
                {activeGoals.length > 5 ? (
                  <p className="mt-3 text-xs text-ink-faint">
                    {activeGoals.length - 5} more active{" "}
                    {activeGoals.length - 5 === 1 ? "goal" : "goals"} on the goals page.
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
