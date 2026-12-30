"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  Coffee,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Timer,
  Trash2,
} from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import EmptyState from "@/components/ui/empty-state";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { deleteFocusSession, saveFocusSession } from "@/app/actions/focus";
import { formatMinutes } from "@/lib/planner/constants";

const MODES = [
  { value: "focus", label: "Focus" },
  { value: "short", label: "Short break" },
  { value: "long", label: "Long break" },
];

const MODE_LABEL = { focus: "Focus", short: "Short break", long: "Long break" };
const DEFAULT_FOCUS_MINUTES = 25;
const SHORT_BREAK_MINUTES = 5;
const LONG_BREAK_MINUTES = 15;
const MIN_FOCUS_MINUTES = 1;
const MAX_FOCUS_MINUTES = 240;
const BLOCKS_BEFORE_LONG_BREAK = 4;

function clampFocusMinutes(value) {
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return DEFAULT_FOCUS_MINUTES;
  return Math.min(MAX_FOCUS_MINUTES, Math.max(MIN_FOCUS_MINUTES, n));
}

function modeMinutes(mode, focusMinutes) {
  if (mode === "short") return SHORT_BREAK_MINUTES;
  if (mode === "long") return LONG_BREAK_MINUTES;
  return focusMinutes;
}

function clock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function formatSessionDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : format(date, "d MMM yyyy, HH:mm");
}

function FocusView({
  sessions = [],
  goals = [],
  subjects = [],
  topics = [],
  today = "",
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [mode, setMode] = useState("focus");
  const [focusMinutes, setFocusMinutes] = useState(DEFAULT_FOCUS_MINUTES);
  const [secondsLeft, setSecondsLeft] = useState(DEFAULT_FOCUS_MINUTES * 60);
  const [running, setRunning] = useState(false);
  const [blockStart, setBlockStart] = useState(null);
  const [completedBlocks, setCompletedBlocks] = useState(0);
  const [goalId, setGoalId] = useState("");
  const [subjectId, setSubjectId] = useState("");
  const [topicId, setTopicId] = useState("");
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletePending, setDeletePending] = useState(false);

  const deadlineRef = useRef(null);
  const completingRef = useRef(false);

  const goalMap = useMemo(() => new Map(goals.map((g) => [g.id, g])), [goals]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);

  const subjectOptions = goalId
    ? subjects.filter((subject) => subject.goal_id === goalId)
    : subjects;
  const topicOptions = subjectId
    ? topics.filter((topic) => topic.subject_id === subjectId)
    : topicId
      ? topics
      : goalId
        ? topics.filter((topic) => topic.goal_id === goalId)
        : topics;

  const totals = useMemo(() => {
    let total = 0;
    let todayTotal = 0;
    for (const session of sessions) {
      const minutes = Number(session.actual_minutes) || 0;
      total += minutes;
      const started = new Date(session.started_at);
      if (
        today &&
        !Number.isNaN(started.getTime()) &&
        format(started, "yyyy-MM-dd") === today
      ) {
        todayTotal += minutes;
      }
    }
    return { count: sessions.length, total, todayTotal };
  }, [sessions, today]);

  const resetToMode = useCallback(
    (nextMode, minutes) => {
      setRunning(false);
      deadlineRef.current = null;
      setBlockStart(null);
      setMode(nextMode);
      setSecondsLeft(modeMinutes(nextMode, minutes) * 60);
    },
    [],
  );

  const completeBlock = useCallback(async () => {
    if (completingRef.current) return;
    completingRef.current = true;
    try {
      if (mode !== "focus") {
        toast.info("Break finished", "Start a focus block when you are ready.");
        resetToMode("focus", focusMinutes);
        return;
      }

      const endedAt = new Date().toISOString();
      const startedAt =
        blockStart || new Date(Date.now() - focusMinutes * 60 * 1000).toISOString();

      let saved = false;
      try {
        const result = await saveFocusSession({
          goal_id: goalId || "",
          subject_id: subjectId || "",
          topic_id: topicId || "",
          started_at: startedAt,
          ended_at: endedAt,
          planned_minutes: focusMinutes,
          actual_minutes: focusMinutes,
        });
        if (!result?.ok) {
          toast.error("Could not save focus session", result?.message || "Try again.");
        } else {
          saved = true;
          toast.success(result.message || "Focus session saved.");
          router.refresh();
        }
      } catch {
        toast.error("Could not save focus session", "Try again in a moment.");
      }

      const nextCount = saved ? completedBlocks + 1 : completedBlocks;
      setCompletedBlocks(nextCount);
      const nextMode =
        nextCount > 0 && nextCount % BLOCKS_BEFORE_LONG_BREAK === 0 ? "long" : "short";
      resetToMode(nextMode, focusMinutes);
    } finally {
      completingRef.current = false;
    }
  }, [
    mode,
    blockStart,
    focusMinutes,
    goalId,
    subjectId,
    topicId,
    completedBlocks,
    resetToMode,
    router,
    toast,
  ]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
      setSecondsLeft(remaining);
      if (remaining <= 0) {
        setRunning(false);
        deadlineRef.current = null;
        completeBlock();
      }
    }, 250);
    return () => clearInterval(id);
  }, [running, completeBlock]);

  function startTimer() {
    if (running) return;
    const total = modeMinutes(mode, focusMinutes) * 60;
    const base = secondsLeft === 0 ? total : secondsLeft;
    deadlineRef.current = Date.now() + base * 1000;
    if (!blockStart) setBlockStart(new Date().toISOString());
    setRunning(true);
  }

  function pauseTimer() {
    if (!running) return;
    const remaining = Math.max(0, Math.ceil((deadlineRef.current - Date.now()) / 1000));
    setSecondsLeft(remaining);
    setRunning(false);
    deadlineRef.current = null;
  }

  function skip() {
    resetToMode(mode === "focus" ? "short" : "focus", focusMinutes);
  }

  function changeFocusMinutes(event) {
    const next = clampFocusMinutes(event.target.value);
    setFocusMinutes(next);
    if (mode === "focus" && !running) {
      setBlockStart(null);
      setSecondsLeft(next * 60);
    }
  }

  function changeSubject(event) {
    setSubjectId(event.target.value);
    setTopicId("");
  }

  function changeGoal(event) {
    setGoalId(event.target.value);
    setSubjectId("");
    setTopicId("");
  }

  async function confirmDelete() {
    if (!deleteTarget || deletePending) return;
    setDeletePending(true);
    try {
      const result = await deleteFocusSession({ id: deleteTarget.id });
      if (!result?.ok) {
        toast.error("Could not delete focus session", result?.message || "Try again.");
        return;
      }
      toast.success(result.message || "Focus session deleted.");
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("Could not delete focus session", "Try again in a moment.");
    } finally {
      setDeletePending(false);
    }
  }

  const isFocus = mode === "focus";
  const totalSeconds = modeMinutes(mode, focusMinutes) * 60;
  const progress = totalSeconds > 0 ? 1 - secondsLeft / totalSeconds : 0;
  const progressPercent = Math.round(Math.min(1, Math.max(0, progress)) * 100);

  return (
    <div>
      <PageHeader
        eyebrow="Focus Mode"
        title="Focus Mode"
        description="A distraction-free timer that saves each focus session to your account."
      />

      <div className="grid gap-5 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Timer</CardTitle>
            <p className="text-sm text-ink-muted">
              Completed focus blocks are saved. Breaks are not saved.
            </p>
          </CardHeader>
          <CardContent>
            <div className="mb-5 flex flex-wrap gap-2" role="group" aria-label="Timer mode">
              {MODES.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => resetToMode(item.value, focusMinutes)}
                  aria-pressed={mode === item.value}
                  className={`rounded-lg border px-3 py-2 text-sm transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                    mode === item.value
                      ? "border-accent/60 bg-panel/80 text-ink"
                      : "border-line bg-panel/60 text-ink-muted"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col items-center rounded-2xl border border-line bg-panel/50 px-6 py-8">
              <span className="mb-2 text-xs font-medium uppercase tracking-[0.14em] text-accent/90">
                {running
                  ? MODE_LABEL[mode]
                  : mode === "focus" && progressPercent > 0
                    ? "Paused · Focus"
                    : MODE_LABEL[mode]}
              </span>
              <div
                className="font-mono text-6xl font-semibold tracking-tight text-ink tabular-nums sm:text-7xl"
                role="timer"
                aria-live="off"
                aria-label={`${clock(secondsLeft)} remaining`}
              >
                {clock(secondsLeft)}
              </div>
              <div
                className="mt-5 h-1.5 w-full max-w-sm overflow-hidden rounded-full bg-panel-2"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={progressPercent}
                aria-label="Timer progress"
              >
                <div
                  className="h-full rounded-full bg-accent transition-[width] duration-300"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <p className="mt-3 text-xs text-ink-faint">
                {isFocus
                  ? `${formatMinutes(focusMinutes)} focus block`
                  : `${MODE_LABEL[mode]} · ${formatMinutes(modeMinutes(mode, focusMinutes))}`}
              </p>

              <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                {running ? (
                  <Button onClick={pauseTimer}>
                    <Pause className="h-4 w-4" aria-hidden="true" />
                    Pause
                  </Button>
                ) : (
                  <Button onClick={startTimer}>
                    <Play className="h-4 w-4" aria-hidden="true" />
                    {progressPercent > 0 ? "Resume" : "Start"}
                  </Button>
                )}
                <Button variant="secondary" onClick={() => resetToMode(mode, focusMinutes)}>
                  <RotateCcw className="h-4 w-4" aria-hidden="true" />
                  Reset
                </Button>
                <Button variant="secondary" onClick={skip}>
                  <SkipForward className="h-4 w-4" aria-hidden="true" />
                  {isFocus ? "Skip to break" : "Skip break"}
                </Button>
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <Field
                label="Focus length (minutes)"
                htmlFor="focus-minutes"
                hint="Choose 1 to 240 minutes."
              >
                <Input
                  id="focus-minutes"
                  type="number"
                  min={MIN_FOCUS_MINUTES}
                  max={MAX_FOCUS_MINUTES}
                  step={1}
                  value={focusMinutes}
                  onChange={changeFocusMinutes}
                  disabled={running && isFocus}
                />
              </Field>
              <div className="flex items-end">
                <p className="text-xs leading-relaxed text-ink-faint">
                  You completed {completedBlocks} focus block
                  {completedBlocks === 1 ? "" : "s"} in this visit. A long break starts after{" "}
                  {BLOCKS_BEFORE_LONG_BREAK} blocks.
                </p>
              </div>
            </div>

            <div className="mt-5 border-t border-line pt-5">
              <h3 className="mb-3 text-sm font-semibold text-ink">Link this session</h3>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="Goal" htmlFor="focus-goal" optional>
                  <Select id="focus-goal" value={goalId} onChange={changeGoal}>
                    <option value="">No goal</option>
                    {goals.map((goal) => (
                      <option key={goal.id} value={goal.id}>
                        {goal.title}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Subject" htmlFor="focus-subject" optional>
                  <Select id="focus-subject" value={subjectId} onChange={changeSubject}>
                    <option value="">No subject</option>
                    {subjectOptions.map((subject) => (
                      <option key={subject.id} value={subject.id}>
                        {subject.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Topic" htmlFor="focus-topic" optional>
                  <Select
                    id="focus-topic"
                    value={topicId}
                    onChange={(event) => setTopicId(event.target.value)}
                  >
                    <option value="">No topic</option>
                    {topicOptions.map((topic) => (
                      <option key={topic.id} value={topic.id}>
                        {topic.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardContent className="grid grid-cols-3 gap-3 py-4">
              <div>
                <p className="text-xs text-ink-faint">Sessions</p>
                <p className="mt-1 text-xl font-semibold text-ink">{totals.count}</p>
              </div>
              <div>
                <p className="text-xs text-ink-faint">Total time</p>
                <p className="mt-1 text-xl font-semibold text-ink">
                  {formatMinutes(totals.total)}
                </p>
              </div>
              <div>
                <p className="text-xs text-ink-faint">Today</p>
                <p className="mt-1 text-xl font-semibold text-ink">
                  {formatMinutes(totals.todayTotal)}
                </p>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Session history</CardTitle>
            </CardHeader>
            <CardContent>
              {sessions.length === 0 ? (
                <EmptyState
                  icon={Timer}
                  title="No focus sessions yet"
                  description="Start the timer and finish a focus block. It will show up here."
                  className="px-4 py-8"
                />
              ) : (
                <ul className="space-y-2.5">
                  {sessions.map((session) => {
                    const goal = goalMap.get(session.goal_id);
                    const subject = subjectMap.get(session.subject_id);
                    const topic = topicMap.get(session.topic_id);
                    return (
                      <li
                        key={session.id}
                        className="rounded-lg border border-line bg-panel/60 p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-ink">
                              <Coffee className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                              {formatMinutes(session.actual_minutes)}
                              {Number(session.actual_minutes) < Number(session.planned_minutes) ? (
                                <Badge variant="warning">
                                  Planned {formatMinutes(session.planned_minutes)}
                                </Badge>
                              ) : null}
                            </p>
                            <p className="mt-0.5 text-xs text-ink-faint">
                              {formatSessionDate(session.started_at)}
                            </p>
                            {goal || subject || topic ? (
                              <p className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                                {goal ? <span>{goal.title}</span> : null}
                                {subject ? <span>{subject.name}</span> : null}
                                {topic ? <span>{topic.name}</span> : null}
                              </p>
                            ) : null}
                          </div>
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label="Delete focus session"
                            title="Delete focus session"
                            onClick={() => setDeleteTarget(session)}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (deletePending ? null : setDeleteTarget(null))}
        onConfirm={confirmDelete}
        loading={deletePending}
        title="Delete this focus session?"
        description="This removes the session from your history and totals. This cannot be undone."
        confirmLabel="Delete session"
      />
    </div>
  );
}

export default FocusView;
