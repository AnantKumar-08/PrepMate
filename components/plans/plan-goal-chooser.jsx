"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarDays, Plus, Sparkles, Target } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button, { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import EmptyState from "@/components/ui/empty-state";
import AiGoalModal from "@/components/plans/ai-goal-modal";
import { GOAL_PRIORITY_LABELS, GOAL_STATUS_LABELS } from "@/lib/validation/goals";
import { PRIORITY_BADGE } from "@/lib/planner/constants";
import { formatDisplayDate } from "@/lib/goals/duration";

const STATUS_BADGE = { active: "success", paused: "warning", archived: "neutral" };

const STEPS = [
  {
    title: "1. Pick a goal",
    text: "Use a goal with topics, or create a new goal from an approved syllabus.",
  },
  {
    title: "2. Check your time",
    text: "PrepTrack compares the study time you need with the time you have. This runs before AI is called.",
  },
  {
    title: "3. AI drafts the plan",
    text: "The AI proposes a day-wise plan with study, practice, revision, mock tests and breaks.",
  },
  {
    title: "4. You review and approve",
    text: "Edit, move, lock or regenerate days. Tasks are saved to your planner only after you approve.",
  },
];

export default function PlanGoalChooser({ goals, syllabuses, ai, today, defaultLevel }) {
  const [aiGoalOpen, setAiGoalOpen] = useState(false);

  return (
    <div>
      <PageHeader
        eyebrow="Study plan"
        title="AI study plan"
        description="Turn your topics into a day-wise study plan. First PrepTrack checks if your time is enough. Then the AI drafts a proposal that you review, edit and approve."
        actions={
          <>
            <Link href="/planner" className={buttonClass({ variant: "secondary", size: "md" })}>
              <CalendarDays className="h-4 w-4" aria-hidden="true" />
              Daily Planner
            </Link>
            <Button onClick={() => setAiGoalOpen(true)}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              New goal with AI
            </Button>
          </>
        }
      />

      {!ai.configured ? (
        <div
          role="note"
          className="mb-6 rounded-xl border border-warn/30 bg-warn/10 px-4 py-3 text-xs leading-relaxed text-amber-100"
        >
          <p className="font-medium">AI provider is not configured</p>
          <p className="mt-1">{ai.message}</p>
          <p className="mt-1">
            See SETUP.md section 10 for setup steps for OpenAI, Google Gemini and Anthropic Claude.
            You can still plan by hand in the Daily Planner.
          </p>
        </div>
      ) : null}

      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step) => (
          <div key={step.title} className="rounded-xl border border-line bg-panel/60 p-4">
            <p className="text-sm font-medium text-ink">{step.title}</p>
            <p className="mt-1 text-xs leading-relaxed text-ink-muted">{step.text}</p>
          </div>
        ))}
      </div>

      {goals.length === 0 ? (
        <EmptyState
          icon={Target}
          title="No goals yet"
          description="Create a goal with AI from an approved syllabus, or create a goal manually, add topics, then build a study plan."
        >
          <Button onClick={() => setAiGoalOpen(true)}>
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            New goal with AI
          </Button>
          <Link href="/goals" className={buttonClass({ variant: "secondary" })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Create a goal manually
          </Link>
        </EmptyState>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {goals.map((goal) => {
            const hasTopics = goal.topicCount > 0;
            return (
              <Card key={goal.id} className="flex flex-col">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="truncate">{goal.title}</CardTitle>
                      {goal.exam_name ? (
                        <CardDescription className="mt-0.5 text-xs">{goal.exam_name}</CardDescription>
                      ) : null}
                    </div>
                    <Badge variant={STATUS_BADGE[goal.status] ?? "neutral"}>
                      {GOAL_STATUS_LABELS[goal.status] ?? goal.status}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                    <Badge variant={PRIORITY_BADGE[goal.priority] ?? "neutral"}>
                      {GOAL_PRIORITY_LABELS[goal.priority] ?? goal.priority} priority
                    </Badge>
                    <span className="inline-flex items-center gap-1.5">
                      <CalendarDays className="h-3.5 w-3.5 text-ink-faint" aria-hidden="true" />
                      {goal.deadline
                        ? `Deadline ${formatDisplayDate(goal.deadline, "d MMM yyyy")}`
                        : "No fixed deadline"}
                    </span>
                    <span>{goal.topicCount} {goal.topicCount === 1 ? "topic" : "topics"}</span>
                  </div>

                  {goal.proposed ? (
                    <p className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
                      A plan proposal from {formatDisplayDate(String(goal.proposed.created_at).slice(0, 10), "d MMM yyyy")} is waiting for your review. It is not saved to your planner.
                    </p>
                  ) : null}

                  {!hasTopics ? (
                    <p className="rounded-lg border border-line bg-panel-2/40 px-3 py-2 text-xs leading-relaxed text-ink-muted">
                      This goal has no topics yet. Open the goal to add topics, or approve a syllabus for it first.
                    </p>
                  ) : null}
                </CardContent>
                <CardContent className="flex flex-wrap items-center gap-2 border-t border-line !py-4">
                  {goal.proposed ? (
                    <Link
                      href={`/planner/plan/${goal.proposed.id}`}
                      className={buttonClass({ variant: "primary", size: "sm" })}
                    >
                      Review proposal
                    </Link>
                  ) : null}
                  {hasTopics ? (
                    <Link
                      href={`/planner/plan?goal=${goal.id}`}
                      className={buttonClass({
                        variant: goal.proposed ? "secondary" : "primary",
                        size: "sm",
                      })}
                    >
                      {goal.proposed ? "Build a new plan" : "Build study plan"}
                    </Link>
                  ) : null}
                  <Link
                    href={`/goals/${goal.id}`}
                    className={buttonClass({ variant: "ghost", size: "sm" })}
                  >
                    Open goal
                  </Link>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {aiGoalOpen ? (
        <AiGoalModal
          open
          onClose={() => setAiGoalOpen(false)}
          syllabuses={syllabuses}
          today={today}
          defaultLevel={defaultLevel}
        />
      ) : null}
    </div>
  );
}
