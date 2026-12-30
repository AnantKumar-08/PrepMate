"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Button, { buttonClass } from "@/components/ui/button";
import Checkbox from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import PlanFeasibilityPanel from "@/components/plans/feasibility-panel";
import { WEEK_DAYS } from "@/lib/validation/profile";
import {
  HOLIDAY_LIMIT,
  INTENSITY_OPTIONS,
  PREPARATION_LEVEL_LABELS,
  PREPARATION_LEVEL_VALUES,
  computeFeasibility,
} from "@/lib/plans/feasibility";
import { formatDisplayDate, parseDateOnly } from "@/lib/goals/duration";
import { cn } from "@/lib/utils";

function initialStart(goal, today) {
  return goal?.start_date && goal.start_date > today ? goal.start_date : today;
}

function initialHours(goal, profile) {
  const stored = goal?.daily_study_hours ?? profile?.daily_study_hours;
  return stored != null && Number(stored) > 0 ? String(stored) : "2";
}

function initialStudyDays(goal, profile) {
  if (Array.isArray(goal?.weekly_study_days) && goal.weekly_study_days.length > 0) {
    return [...goal.weekly_study_days].sort((a, b) => a - b);
  }
  if (Array.isArray(profile?.weekly_study_days) && profile.weekly_study_days.length > 0) {
    return [...profile.weekly_study_days].sort((a, b) => a - b);
  }
  return [1, 2, 3, 4, 5, 6];
}

function initialLevel(goal, profile) {
  if (PREPARATION_LEVEL_VALUES.includes(goal?.preparation_level)) return goal.preparation_level;
  if (PREPARATION_LEVEL_VALUES.includes(profile?.preparation_level)) return profile.preparation_level;
  return "beginner";
}

/**
 * Plan builder: collect the goal's time and topic choices, run the live
 * feasibility check, then ask the server route to create a draft proposal.
 * No tasks are saved here.
 */
export default function PlanBuilder({ goal, topics, profile, proposals = [], ai, today }) {
  const router = useRouter();
  const { toast } = useToast();

  const [startDate, setStartDate] = useState(() => initialStart(goal, today));
  const [targetDate, setTargetDate] = useState(() => goal?.deadline ?? "");
  const [dailyHours, setDailyHours] = useState(() => initialHours(goal, profile));
  const [studyDays, setStudyDays] = useState(() => initialStudyDays(goal, profile));
  const [holidays, setHolidays] = useState([]);
  const [holidayInput, setHolidayInput] = useState("");
  const [level, setLevel] = useState(() => initialLevel(goal, profile));
  const [intensity, setIntensity] = useState("balanced");
  const [includeRevision, setIncludeRevision] = useState(true);
  const [includeMock, setIncludeMock] = useState(true);
  const [includedIds, setIncludedIds] = useState(() => topics.map((topic) => topic.id));
  const [consent, setConsent] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");

  const latestProposed = proposals.find((item) => item.status === "proposed") ?? null;

  const hoursValid = Number(dailyHours) >= 0.5 && Number(dailyHours) <= 16;

  const feasibility = useMemo(
    () =>
      computeFeasibility({
        topics,
        includedTopicIds: includedIds,
        startDate,
        targetDate: targetDate || null,
        dailyHours: Number(dailyHours),
        studyDays,
        holidays,
        level,
        intensity,
        includeRevision,
        includeMock,
        today,
      }),
    [
      topics,
      includedIds,
      startDate,
      targetDate,
      dailyHours,
      studyDays,
      holidays,
      level,
      intensity,
      includeRevision,
      includeMock,
      today,
    ],
  );

  const groups = useMemo(() => {
    const map = new Map();
    for (const topic of topics) {
      const key = topic.subject_name || "General";
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(topic);
    }
    return [...map.entries()].map(([subject, items]) => ({ subject, items }));
  }, [topics]);

  function toggleDay(day) {
    setStudyDays((prev) =>
      prev.includes(day)
        ? prev.filter((value) => value !== day)
        : [...prev, day].sort((a, b) => a - b),
    );
  }

  function toggleTopic(topicId) {
    setIncludedIds((prev) =>
      prev.includes(topicId) ? prev.filter((id) => id !== topicId) : [...prev, topicId],
    );
  }

  function addHoliday() {
    if (!parseDateOnly(holidayInput)) return;
    if (holidays.includes(holidayInput)) {
      setHolidayInput("");
      return;
    }
    if (holidays.length >= HOLIDAY_LIMIT) return;
    setHolidays((prev) => [...prev, holidayInput].sort());
    setHolidayInput("");
  }

  function removeHoliday(date) {
    setHolidays((prev) => prev.filter((value) => value !== date));
  }

  async function handleGenerate() {
    if (generating || !feasibility.canGenerate || !consent) return;
    setError("");
    setGenerating(true);
    try {
      const response = await fetch("/api/plan/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          goal_id: goal.id,
          start_date: startDate,
          target_deadline: targetDate || null,
          daily_study_hours: Number(dailyHours),
          weekly_study_days: studyDays,
          holidays,
          preparation_level: level,
          intensity,
          include_revision: includeRevision,
          include_mock: includeMock,
          included_topic_ids: includedIds,
          consent: true,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) {
        setError(data.message || "Could not generate the study plan. Try again.");
        return;
      }
      toast.success(
        "Proposal ready to review",
        "Review and edit the plan, then approve it. Nothing is added to your planner yet.",
      );
      router.push(`/planner/plan/${data.generationId}`);
      router.refresh();
    } catch {
      setError("Could not reach the server. Check your connection and try again.");
    } finally {
      setGenerating(false);
    }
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
        title="Build a study plan"
        description={`Goal: ${goal.title}. First PrepTrack checks your time. Then the AI drafts a day-wise proposal that you review, edit and approve. Nothing is added to your planner until you approve it.`}
      />

      {latestProposed ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-warn/30 bg-warn/[0.06] px-4 py-3 text-xs leading-relaxed text-amber-100">
          <span>
            You already have a draft proposal for this goal. Building a new one does not change it
            until a new proposal is generated.
          </span>
          <Link
            href={`/planner/plan/${latestProposed.id}`}
            className={buttonClass({ variant: "secondary", size: "sm" })}
          >
            Review current proposal
          </Link>
        </div>
      ) : null}

      {topics.length === 0 ? (
        <div className="rounded-xl border border-line bg-panel/60 p-6">
          <h2 className="text-base font-semibold text-ink">This goal has no topics yet</h2>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted">
            A study plan schedules topics. Open the goal to add subjects and topics, or approve a
            syllabus and link it to this goal. Then come back here to build the plan.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href={`/goals/${goal.id}`} className={buttonClass({ variant: "primary" })}>
              Open goal
            </Link>
            <Link href="/syllabus" className={buttonClass({ variant: "secondary" })}>
              Open Syllabus Manager
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle>Dates</CardTitle>
                <CardDescription>
                  When the plan starts and the date you want to be ready by.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <Field label="Plan start date" htmlFor="plan-start" hint="Today or a later date.">
                  <Input
                    id="plan-start"
                    type="date"
                    value={startDate}
                    min={today}
                    onChange={(event) => {
                      setStartDate(event.target.value);
                      setError("");
                    }}
                    disabled={generating}
                  />
                </Field>
                <Field
                  label="Target deadline"
                  htmlFor="plan-target"
                  optional
                  hint="Leave empty to let PrepTrack estimate the finish date from your hours."
                >
                  <Input
                    id="plan-target"
                    type="date"
                    value={targetDate}
                    min={startDate || today}
                    onChange={(event) => {
                      setTargetDate(event.target.value);
                      setError("");
                    }}
                    disabled={generating}
                  />
                </Field>
                <p className="rounded-lg border border-line bg-panel-2/30 px-3 py-2 text-xs leading-relaxed text-ink-faint sm:col-span-2">
                  Goal dates on record: starts {formatDisplayDate(goal.start_date, "d MMM yyyy")},
                  {" "}
                  {goal.deadline
                    ? `deadline ${formatDisplayDate(goal.deadline, "d MMM yyyy")}.`
                    : "no fixed deadline."}{" "}
                  Changing the target deadline here changes only this plan. You can choose to move
                  the goal deadline when you approve the plan.
                </p>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Study time</CardTitle>
                <CardDescription>
                  Be realistic. A plan only works if you can keep the pace. The plan never assumes
                  seven study days a week.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Daily study hours"
                    htmlFor="plan-hours"
                    error={!hoursValid ? "Enter daily study hours between 0.5 and 16." : undefined}
                    hint="For example 2 or 2.5 hours on a study day."
                  >
                    <Input
                      id="plan-hours"
                      type="number"
                      inputMode="decimal"
                      min="0.5"
                      max="16"
                      step="0.5"
                      value={dailyHours}
                      onChange={(event) => {
                        setDailyHours(event.target.value);
                        setError("");
                      }}
                      disabled={generating}
                      aria-invalid={!hoursValid ? "true" : undefined}
                    />
                  </Field>
                </div>

                <fieldset>
                  <legend className="text-sm font-medium text-ink">Weekly study days</legend>
                  <p className="mt-0.5 text-xs text-ink-faint">
                    Pick the days you can study each week. Other days are rest days.
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {WEEK_DAYS.map((day) => {
                      const checked = studyDays.includes(day.value);
                      return (
                        <label key={day.value} className="cursor-pointer">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleDay(day.value)}
                            disabled={generating}
                            className="peer sr-only"
                          />
                          <span
                            className={cn(
                              "flex h-9 min-w-12 items-center justify-center rounded-lg border px-3 text-xs font-medium transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-accent/60 peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas",
                              checked
                                ? "border-accent/50 bg-accent/10 text-accent"
                                : "border-line bg-panel/80 text-ink-muted hover:border-line-strong hover:text-ink",
                            )}
                          >
                            {day.label}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {studyDays.length === 0 ? (
                    <p role="alert" className="mt-1.5 text-xs text-bad">
                      Pick at least one study day each week.
                    </p>
                  ) : null}
                </fieldset>

                <div>
                  <p className="text-sm font-medium text-ink">Preferred holidays</p>
                  <p className="mt-0.5 text-xs text-ink-faint">
                    Dates to skip, for example festivals or family events. Up to {HOLIDAY_LIMIT}.
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-end gap-2">
                    <div className="w-full max-w-[13rem]">
                      <Input
                        type="date"
                        aria-label="Holiday date"
                        value={holidayInput}
                        min={today}
                        onChange={(event) => setHolidayInput(event.target.value)}
                        disabled={generating || holidays.length >= HOLIDAY_LIMIT}
                      />
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={addHoliday}
                      disabled={
                        generating ||
                        !parseDateOnly(holidayInput) ||
                        holidays.includes(holidayInput) ||
                        holidays.length >= HOLIDAY_LIMIT
                      }
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Add holiday
                    </Button>
                  </div>
                  {holidays.length > 0 ? (
                    <ul className="mt-2.5 flex flex-wrap gap-1.5">
                      {holidays.map((date) => (
                        <li key={date}>
                          <span className="inline-flex items-center gap-1 rounded-md border border-line bg-panel-2 px-2 py-0.5 text-[11px] font-medium text-ink-muted">
                            {formatDisplayDate(date, "d MMM yyyy")}
                            <button
                              type="button"
                              onClick={() => removeHoliday(date)}
                              aria-label={`Remove holiday ${formatDisplayDate(date, "d MMM yyyy")}`}
                              disabled={generating}
                              className="rounded p-0.5 text-ink-faint transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                            >
                              <X className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Preparation preferences</CardTitle>
                <CardDescription>
                  These shape the estimates and the sessions the AI proposes. Change them if they
                  do not match how you study.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field
                    label="Current preparation level"
                    htmlFor="plan-level"
                    hint="Beginner needs about 20% more time; advanced about 15% less."
                  >
                    <Select
                      id="plan-level"
                      value={level}
                      onChange={(event) => setLevel(event.target.value)}
                      disabled={generating}
                    >
                      {PREPARATION_LEVEL_VALUES.map((value) => (
                        <option key={value} value={value}>
                          {PREPARATION_LEVEL_LABELS[value]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field
                    label="Preparation intensity"
                    htmlFor="plan-intensity"
                    hint="How much of your daily hours the plan may use."
                  >
                    <Select
                      id="plan-intensity"
                      value={intensity}
                      onChange={(event) => setIntensity(event.target.value)}
                      disabled={generating}
                    >
                      {INTENSITY_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
                <p className="rounded-lg border border-line bg-panel-2/30 px-3 py-2 text-xs leading-relaxed text-ink-faint">
                  {INTENSITY_OPTIONS.find((option) => option.value === intensity)?.description}
                </p>

                <div className="space-y-3">
                  <label className="flex items-start gap-2.5 text-sm text-ink">
                    <Checkbox
                      className="mt-0.5"
                      checked={includeRevision}
                      onChange={(event) => setIncludeRevision(event.target.checked)}
                      disabled={generating}
                    />
                    <span>
                      Include revision sessions
                      <span className="block text-xs text-ink-faint">
                        Adds short revision sessions after topics are learned, plus a final revision
                        when time allows.
                      </span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2.5 text-sm text-ink">
                    <Checkbox
                      className="mt-0.5"
                      checked={includeMock}
                      onChange={(event) => setIncludeMock(event.target.checked)}
                      disabled={generating}
                    />
                    <span>
                      Include mock tests
                      <span className="block text-xs text-ink-faint">
                        Adds a mock test about once every 5 study days, with a short review after
                        it when time allows.
                      </span>
                    </span>
                  </label>
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle>Topics</CardTitle>
                    <CardDescription>
                      Unticked topics stay in your goal but are left out of this plan. Nothing is
                      dropped without telling you.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setIncludedIds(topics.map((topic) => topic.id))}
                      disabled={generating || includedIds.length === topics.length}
                    >
                      Select all
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setIncludedIds([])}
                      disabled={generating || includedIds.length === 0}
                    >
                      Clear
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <p className="mb-2 text-xs text-ink-faint">
                  {includedIds.length} of {topics.length}{" "}
                  {topics.length === 1 ? "topic" : "topics"} included
                </p>
                <div className="scrollbar-slim max-h-96 overflow-y-auto rounded-lg border border-line">
                  {groups.map((group) => (
                    <div key={group.subject}>
                      <p className="sticky top-0 z-[1] border-b border-line bg-panel-2 px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.1em] text-ink-muted">
                        {group.subject}
                      </p>
                      <ul className="divide-y divide-line">
                        {group.items.map((topic) => {
                          const checked = includedIds.includes(topic.id);
                          return (
                            <li key={topic.id}>
                              <label className="flex cursor-pointer items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-panel-2/40">
                                <Checkbox
                                  className="mt-0.5"
                                  checked={checked}
                                  onChange={() => toggleTopic(topic.id)}
                                  disabled={generating}
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm text-ink">{topic.name}</span>
                                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-faint">
                                    {topic.chapter_name ? <span>{topic.chapter_name}</span> : null}
                                    {topic.difficulty ? (
                                      <span>Difficulty {topic.difficulty}/5</span>
                                    ) : null}
                                    {topic.importance ? (
                                      <span>Importance {topic.importance}/5</span>
                                    ) : null}
                                  </span>
                                </span>
                              </label>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-6">
            <PlanFeasibilityPanel
              feasibility={feasibility}
              includedCount={includedIds.length}
              onApplyDeadline={(date) => setTargetDate(date)}
              onApplyHours={(hours) => setDailyHours(String(hours))}
              onApplyHighImportance={(topicIds) => setIncludedIds(topicIds)}
              onApplyIntensive={() => setIntensity("intensive")}
            />

            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
                  Generate the proposal
                </CardTitle>
                <CardDescription>
                  The result is a proposal. You review and edit it before anything is saved.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                {ai.configured ? (
                  <>
                    <p className="text-xs leading-relaxed text-ink-faint">
                      PrepTrack sends your topic names, dates and study preferences to{" "}
                      {ai.providerLabel} ({ai.model}) to draft the plan. No account details are
                      sent. AI usage is billed by your provider and is not free.
                    </p>
                    <label className="flex items-start gap-2.5 text-sm leading-relaxed text-ink">
                      <Checkbox
                        className="mt-0.5"
                        checked={consent}
                        onChange={(event) => setConsent(event.target.checked)}
                        disabled={generating}
                      />
                      <span>
                        I agree that PrepTrack may send these topics and settings to{" "}
                        {ai.providerLabel} to generate a plan proposal.
                      </span>
                    </label>
                    {error ? (
                      <div
                        role="alert"
                        className="rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-xs leading-relaxed text-rose-200"
                      >
                        {error}
                      </div>
                    ) : null}
                    <Button
                      className="w-full"
                      onClick={handleGenerate}
                      loading={generating}
                      disabled={!feasibility.canGenerate || !consent || generating}
                    >
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      {generating ? "Writing your plan…" : "Generate proposal"}
                    </Button>
                    {!feasibility.canGenerate ? (
                      <p className="text-xs leading-relaxed text-ink-faint">
                        Fix the items in the feasibility check first. No AI request is sent until the
                        plan fits your time.
                      </p>
                    ) : !consent ? (
                      <p className="text-xs text-ink-faint">Tick the consent box first.</p>
                    ) : (
                      <p className="text-xs leading-relaxed text-ink-faint">
                        Generating can take up to a minute. The plan stays a draft until you approve
                        it.
                      </p>
                    )}
                  </>
                ) : (
                  <div
                    role="note"
                    className="rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-3 text-xs leading-relaxed text-amber-100"
                  >
                    <p className="flex items-center gap-2 font-medium text-warn">
                      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
                      AI provider is not configured
                    </p>
                    <p className="mt-1">{ai.message}</p>
                    <p className="mt-1">
                      See SETUP.md section 10 for setup steps for OpenAI, Google Gemini and
                      Anthropic Claude. You can still add tasks by hand in the Daily Planner.
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      <Link
                        href="/planner"
                        className={buttonClass({ variant: "secondary", size: "sm" })}
                      >
                        <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
                        Open Daily Planner
                      </Link>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
