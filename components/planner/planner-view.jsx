"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  addDays,
  addMonths,
  addWeeks,
  endOfMonth,
  endOfWeek,
  eachDayOfInterval,
  format,
  isSameMonth,
  parseISO,
  startOfMonth,
  startOfWeek,
} from "date-fns";
import {
  AlertTriangle,
  Calendar,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  List,
  Plus,
  Sparkles,
} from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Button, { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import Badge from "@/components/ui/badge";
import EmptyState from "@/components/ui/empty-state";
import Modal from "@/components/ui/modal";
import Spinner from "@/components/ui/spinner";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import TaskItem from "@/components/planner/task-item";
import TaskFormModal from "@/components/planner/task-form-modal";
import { useToast } from "@/components/ui/toast";
import {
  applyReschedule,
  deleteTask as deleteTaskAction,
  duplicateTask as duplicateTaskAction,
  rescheduleTask,
  setTaskCompletion,
  suggestMissedReschedule,
} from "@/app/actions/tasks";
import { formatDisplayDate, parseDateOnly, toDateString } from "@/lib/goals/duration";
import { groupTasksByDate, sortTasksForDay } from "@/lib/planner/tasks";
import { PRIORITY_RANK, formatMinutes } from "@/lib/planner/constants";
import { DEFAULT_DAILY_MINUTES } from "@/lib/planner/reschedule";
import { cn } from "@/lib/utils";

const VIEWS = [
  { value: "day", label: "Day", icon: CalendarDays },
  { value: "week", label: "Week", icon: Calendar },
  { value: "month", label: "Month", icon: LayoutGrid },
  { value: "list", label: "List", icon: List },
];

const WEEKDAY_HEADERS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function shiftDate(date, view, amount) {
  const base = parseDateOnly(date) ?? new Date();
  if (view === "week") return toDateString(addWeeks(base, amount));
  if (view === "month") return toDateString(addMonths(base, amount));
  return toDateString(addDays(base, amount));
}

function viewLabel(view, date, today) {
  const base = parseDateOnly(date) ?? new Date();
  if (view === "list") return "All tasks, grouped by date";
  if (view === "month") return format(base, "MMMM yyyy");
  if (view === "week") {
    const start = startOfWeek(base, { weekStartsOn: 1 });
    const end = endOfWeek(base, { weekStartsOn: 1 });
    if (start.getFullYear() === end.getFullYear()) {
      if (start.getMonth() === end.getMonth()) {
        return `${format(start, "d")} - ${format(end, "d MMM yyyy")}`;
      }
      return `${format(start, "d MMM")} - ${format(end, "d MMM yyyy")}`;
    }
    return `${format(start, "d MMM yyyy")} - ${format(end, "d MMM yyyy")}`;
  }
  return `${format(base, "EEEE, d MMM yyyy")}${date === today ? " · Today" : ""}`;
}

function studyDayNames(days) {
  const names = (days ?? []).map((day) => DAY_NAMES[day]).filter(Boolean);
  return names.join(", ");
}

export default function PlannerView({
  view,
  date,
  today,
  tasks,
  goals,
  subjects,
  topics,
  profile,
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [navPending, startNav] = useTransition();
  const [busyIds, setBusyIds] = useState(() => new Set());
  const [taskModal, setTaskModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletePending, setDeletePending] = useState(false);
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverDate, setDragOverDate] = useState(null);
  const [suggestLoading, setSuggestLoading] = useState(false);
  const [suggestion, setSuggestion] = useState(null);
  const [applyPending, startApply] = useTransition();

  const dateObj = parseISO(date);

  const tasksByDate = useMemo(() => {
    const groups = groupTasksByDate(tasks);
    const out = {};
    for (const key of Object.keys(groups)) out[key] = sortTasksForDay(groups[key]);
    return out;
  }, [tasks]);

  const missedTasks = useMemo(
    () =>
      tasks
        .filter((task) => task.is_missed)
        .sort(
          (a, b) =>
            a.scheduled_date.localeCompare(b.scheduled_date) ||
            (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0),
        ),
    [tasks],
  );

  const weekDays = useMemo(() => {
    const start = startOfWeek(dateObj, { weekStartsOn: 1 });
    return Array.from({ length: 7 }, (_, index) => toDateString(addDays(start, index)));
  }, [dateObj]);

  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(dateObj), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(dateObj), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end }).map((day) => toDateString(day));
  }, [dateObj]);

  const monthWeeks = useMemo(() => {
    const weeks = [];
    for (let i = 0; i < monthDays.length; i += 7) weeks.push(monthDays.slice(i, i + 7));
    return weeks;
  }, [monthDays]);

  const listDates = useMemo(() => Object.keys(tasksByDate).sort(), [tasksByDate]);

  function go(nextView, nextDate) {
    if (navPending) return;
    const params = new URLSearchParams();
    params.set("view", nextView);
    if (nextDate) params.set("date", nextDate);
    startNav(() => router.push(`/planner?${params.toString()}`));
  }

  function setBusy(id, value) {
    setBusyIds((prev) => {
      const next = new Set(prev);
      if (value) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function runTaskAction(id, action, errorTitle = "Could not update the task", refresh = true) {
    setBusy(id, true);
    try {
      const result = await action();
      if (!result?.ok) {
        toast.error(errorTitle, result?.message || "Try again.");
      } else if (result.message) {
        toast.success(result.message);
      }
      if (refresh) router.refresh();
      return result;
    } catch {
      toast.error(errorTitle, "Try again in a moment.");
      return null;
    } finally {
      setBusy(id, false);
    }
  }

  function toggleTask(task, checked) {
    return runTaskAction(task.id, () =>
      setTaskCompletion({ id: task.id, completed: checked }),
    );
  }

  function duplicate(task) {
    return runTaskAction(task.id, () => duplicateTaskAction({ id: task.id }));
  }

  function moveTask(task, toDate) {
    if (!toDate || task.scheduled_date === toDate) return Promise.resolve(null);
    return runTaskAction(
      task.id,
      () => rescheduleTask({ id: task.id, scheduled_date: toDate }),
      "Could not move the task",
    );
  }

  function dropProps(dateStr) {
    return {
      onDragOver: (event) => {
        if (!draggedId) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
        if (dragOverDate !== dateStr) setDragOverDate(dateStr);
      },
      onDragLeave: () => {
        if (dragOverDate === dateStr) setDragOverDate(null);
      },
      onDrop: (event) => {
        event.preventDefault();
        const id = event.dataTransfer.getData("text/plain") || draggedId;
        setDragOverDate(null);
        setDraggedId(null);
        if (!id) return;
        const task = tasks.find((item) => item.id === id);
        if (!task || task.scheduled_date === dateStr) return;
        if (task.is_completed) {
          toast.info("Completed tasks cannot be moved", "Reopen the task first.");
          return;
        }
        moveTask(task, dateStr);
      },
    };
  }

  function openNew(defaultDateValue) {
    setTaskModal({ task: null, date: defaultDateValue });
  }

  function defaultNewDate() {
    return view === "day" ? date : today;
  }

  function itemProps(task, extra = {}) {
    return {
      task,
      today,
      busy: busyIds.has(task.id),
      onToggle: toggleTask,
      onEdit: (item) => setTaskModal({ task: item, date: item.scheduled_date }),
      onDuplicate: duplicate,
      onDelete: (item) => setDeleteTarget(item),
      onDragStart: (id) => setDraggedId(id),
      onDragEnd: () => {
        setDraggedId(null);
        setDragOverDate(null);
      },
      draggable: view !== "list",
      onMoveToday: (item) => moveTask(item, today),
      onMoveTomorrow: (item) =>
        moveTask(item, toDateString(addDays(parseDateOnly(today) ?? new Date(), 1))),
      ...extra,
    };
  }

  async function confirmDelete() {
    if (!deleteTarget || deletePending) return;
    setDeletePending(true);
    try {
      const result = await deleteTaskAction({ id: deleteTarget.id });
      if (!result?.ok) {
        toast.error("Could not delete the task", result?.message || "Try again.");
        return;
      }
      toast.success(result.message || "Task deleted.");
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("Could not delete the task", "Try again in a moment.");
    } finally {
      setDeletePending(false);
    }
  }

  async function handleSuggest() {
    if (suggestLoading) return;
    setSuggestLoading(true);
    try {
      const result = await suggestMissedReschedule();
      if (!result?.ok) {
        toast.error("Could not build a suggestion", result?.message || "Try again.");
        return;
      }
      if (result.empty || (result.moves?.length === 0 && result.unplaced?.length === 0)) {
        toast.info("No missed tasks to reschedule.");
        return;
      }
      setSuggestion(result);
    } catch {
      toast.error("Could not build a suggestion", "Try again in a moment.");
    } finally {
      setSuggestLoading(false);
    }
  }

  function applySuggestion() {
    if (!suggestion || applyPending) return;
    const moves = suggestion.moves.map((move) => ({ id: move.id, scheduled_date: move.to }));
    if (moves.length === 0) return;
    startApply(async () => {
      try {
        const result = await applyReschedule({ moves });
        if (!result?.ok) {
          toast.error("Could not reschedule all tasks", result?.message || "Try again.");
        } else {
          toast.success(result.message || "Tasks rescheduled.");
        }
        setSuggestion(null);
        router.refresh();
      } catch {
        toast.error("Could not reschedule tasks", "Try again in a moment.");
      }
    });
  }

  const dayTasks = tasksByDate[date] ?? [];
  const dayCompleted = dayTasks.filter((task) => task.is_completed).length;
  const dayPlannedMinutes = dayTasks.reduce(
    (sum, task) => sum + (Number(task.estimated_minutes) || 0),
    0,
  );

  const isSeriesParentDelete = Boolean(
    deleteTarget && deleteTarget.recurrence_rule && !deleteTarget.recurrence_parent_id,
  );

  return (
    <div>
      <PageHeader
        eyebrow="Plan"
        title="Daily Planner"
        description="Plan tasks by day, week, month or list. Drag a pending task to another day to reschedule it."
        actions={
          <>
            <Link href="/planner/plan" className={buttonClass({ variant: "secondary", size: "md" })}>
              <Sparkles className="h-4 w-4" aria-hidden="true" />
              AI study plan
            </Link>
            <Button onClick={() => openNew(defaultNewDate())}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New task
            </Button>
          </>
        }
      />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel/60 p-2.5">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Planner view">
          {VIEWS.map((item) => {
            const Icon = item.icon;
            const active = item.value === view;
            return (
              <button
                key={item.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => go(item.value, date)}
                className={cn(
                  "inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                  active
                    ? "bg-accent/10 font-medium text-accent"
                    : "text-ink-muted hover:bg-panel-2 hover:text-ink",
                )}
              >
                <Icon className="h-4 w-4" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {navPending ? <Spinner label="Loading planner" /> : null}
          {view !== "list" ? (
            <>
              <button
                type="button"
                onClick={() => go(view, shiftDate(date, view, -1))}
                aria-label={`Previous ${view}`}
                className={buttonClass({ variant: "secondary", size: "icon" })}
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <span
                className="min-w-[10rem] text-center text-sm font-medium text-ink"
                aria-live="polite"
              >
                {viewLabel(view, date, today)}
              </span>
              <button
                type="button"
                onClick={() => go(view, shiftDate(date, view, 1))}
                aria-label={`Next ${view}`}
                className={buttonClass({ variant: "secondary", size: "icon" })}
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
              {date !== today ? (
                <Button variant="secondary" size="sm" onClick={() => go(view, today)}>
                  Today
                </Button>
              ) : null}
            </>
          ) : (
            <span className="text-sm text-ink-muted">{viewLabel("list", date, today)}</span>
          )}
        </div>
      </div>

      {missedTasks.length > 0 ? (
        <Card className="mb-5 border-warn/25 bg-warn/[0.03]">
          <CardHeader className="flex-row flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex flex-wrap items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-warn" aria-hidden="true" />
                Missed tasks
                <Badge variant="warning">{missedTasks.length}</Badge>
              </CardTitle>
              <CardDescription>
                These tasks are past their date and still pending. Move them yourself, or let
                PrepTrack suggest new dates without overloading one day.
              </CardDescription>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleSuggest}
              loading={suggestLoading}
              disabled={suggestLoading || applyPending}
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Suggest new dates
            </Button>
          </CardHeader>
          <CardContent>
            <div className="scrollbar-slim max-h-80 space-y-2 overflow-y-auto pr-1">
              {missedTasks.map((task) => (
                <TaskItem key={task.id} {...itemProps(task, { showDate: true })} />
              ))}
            </div>
          </CardContent>
        </Card>
      ) : null}

      {view === "day" ? (
        <Card className="overflow-hidden">
          <CardHeader className="flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>{formatDisplayDate(date, "EEEE, d MMMM yyyy")}</CardTitle>
              <CardDescription>
                {dayTasks.length === 0
                  ? "No tasks scheduled."
                  : `${dayCompleted} of ${dayTasks.length} tasks complete · ${formatMinutes(dayPlannedMinutes)} planned`}
              </CardDescription>
            </div>
            <Button size="sm" variant="secondary" onClick={() => openNew(date)}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add task
            </Button>
          </CardHeader>
          <CardContent
            {...dropProps(date)}
            className={cn(
              "space-y-2 transition-colors",
              dragOverDate === date && "bg-accent/[0.06] ring-1 ring-inset ring-accent/40",
            )}
          >
            {dayTasks.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No tasks for this day"
                description={
                  goals.length === 0
                    ? "Create a goal first, then add study tasks to it. You can also add a general task now."
                    : "Add a task or drag one here from another day."
                }
                className="py-8"
              >
                <Button size="sm" onClick={() => openNew(date)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Add task
                </Button>
                {goals.length === 0 ? (
                  <Link href="/goals" className={buttonClass({ variant: "secondary", size: "sm" })}>
                    Create a goal
                  </Link>
                ) : null}
              </EmptyState>
            ) : (
              dayTasks.map((task) => <TaskItem key={task.id} {...itemProps(task)} />)
            )}
          </CardContent>
        </Card>
      ) : null}

      {view === "week" ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-7">
          {weekDays.map((dayStr) => {
            const list = tasksByDate[dayStr] ?? [];
            const isToday = dayStr === today;
            const over = dragOverDate === dayStr;
            return (
              <div
                key={dayStr}
                {...dropProps(dayStr)}
                className={cn(
                  "flex min-h-[10rem] flex-col rounded-xl border bg-panel/50 transition-colors",
                  isToday ? "border-accent/40" : "border-line",
                  over && "bg-accent/[0.07] ring-2 ring-inset ring-accent/50",
                )}
              >
                <div className="flex items-center justify-between gap-1 border-b border-line px-2.5 py-2">
                  <button
                    type="button"
                    onClick={() => go("day", dayStr)}
                    title="Open day view"
                    className="min-w-0 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <p className="text-xs font-medium text-ink">{format(parseISO(dayStr), "EEE")}</p>
                    <p className={cn("text-xs", isToday ? "text-accent" : "text-ink-faint")}>
                      {format(parseISO(dayStr), "d MMM")}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => openNew(dayStr)}
                    aria-label={`Add task on ${formatDisplayDate(dayStr, "EEE d MMM")}`}
                    title="Add task"
                    className="rounded-md p-1 text-ink-faint hover:bg-panel-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex-1 space-y-1.5 p-1.5">
                  {list.length === 0 ? (
                    <p className="px-1 py-2 text-[11px] text-ink-faint">No tasks</p>
                  ) : (
                    list.map((task) => (
                      <TaskItem key={task.id} {...itemProps(task, { compact: true })} />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}

      {view === "month" ? (
        <div className="overflow-hidden rounded-xl border border-line bg-panel/40">
          <div className="grid grid-cols-7 border-b border-line bg-panel-2/50">
            {WEEKDAY_HEADERS.map((day) => (
              <div
                key={day}
                className="px-2 py-2 text-center text-[11px] font-medium uppercase tracking-wide text-ink-faint"
              >
                {day}
              </div>
            ))}
          </div>
          {monthWeeks.map((week, weekIndex) => (
            <div key={week[0]} className="grid grid-cols-7">
              {week.map((dayStr) => {
                const dayDate = parseISO(dayStr);
                const list = tasksByDate[dayStr] ?? [];
                const inMonth = isSameMonth(dayDate, dateObj);
                const isToday = dayStr === today;
                const over = dragOverDate === dayStr;
                const completedCount = list.filter((task) => task.is_completed).length;
                return (
                  <div
                    key={dayStr}
                    {...dropProps(dayStr)}
                    className={cn(
                      "min-h-[6.5rem] border-b border-r border-line p-1.5 transition-colors",
                      weekIndex === monthWeeks.length - 1 && "border-b-0",
                      !inMonth && "bg-canvas/40",
                      over && "bg-accent/[0.08] ring-2 ring-inset ring-accent/50",
                    )}
                  >
                    <div className="mb-1 flex items-center justify-between gap-1">
                      <button
                        type="button"
                        onClick={() => go("day", dayStr)}
                        aria-label={`Open ${formatDisplayDate(dayStr, "d MMMM yyyy")}`}
                        className={cn(
                          "inline-flex h-6 min-w-6 items-center justify-center rounded-md px-1 text-xs transition-colors hover:bg-panel-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                          isToday
                            ? "bg-accent/15 font-semibold text-accent"
                            : inMonth
                              ? "text-ink"
                              : "text-ink-faint",
                        )}
                      >
                        {format(dayDate, "d")}
                      </button>
                      {list.length > 0 ? (
                        <span className="text-[10px] text-ink-faint">
                          {completedCount}/{list.length}
                        </span>
                      ) : null}
                    </div>
                    <div className="space-y-1">
                      {list.slice(0, 3).map((task) => (
                        <button
                          key={task.id}
                          type="button"
                          onClick={() => setTaskModal({ task, date: task.scheduled_date })}
                          draggable={!task.is_completed || undefined}
                          onDragStart={
                            task.is_completed
                              ? undefined
                              : (event) => {
                                  event.stopPropagation();
                                  event.dataTransfer.effectAllowed = "move";
                                  event.dataTransfer.setData("text/plain", task.id);
                                  setDraggedId(task.id);
                                }
                          }
                          onDragEnd={
                            task.is_completed
                              ? undefined
                              : () => {
                                  setDraggedId(null);
                                  setDragOverDate(null);
                                }
                          }
                          title={task.title}
                          className={cn(
                            "block w-full truncate rounded px-1.5 py-1 text-left text-[11px] leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                            task.is_completed
                              ? "bg-ok/10 text-ink-faint line-through"
                              : task.is_missed
                                ? "cursor-grab bg-bad/15 text-rose-200 hover:bg-bad/25 active:cursor-grabbing"
                                : "cursor-grab bg-accent/10 text-cyan-100 hover:bg-accent/20 active:cursor-grabbing",
                          )}
                        >
                          {task.title}
                        </button>
                      ))}
                      {list.length > 3 ? (
                        <button
                          type="button"
                          onClick={() => go("day", dayStr)}
                          className="block w-full px-1 text-left text-[10px] text-ink-faint hover:text-accent"
                        >
                          +{list.length - 3} more
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      ) : null}

      {view === "list" ? (
        <div className="space-y-5">
          <p className="text-xs text-ink-faint">
            Showing tasks from 60 days ago to 180 days ahead, grouped by date. Older missed tasks
            are included too.
          </p>
          {listDates.length === 0 ? (
            <EmptyState
              icon={List}
              title="No tasks yet"
              description="Create your first task to see it here."
              className="py-8"
            >
              <Button onClick={() => openNew(today)}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                New task
              </Button>
            </EmptyState>
          ) : (
            listDates.map((dayStr) => {
              const list = tasksByDate[dayStr];
              const isToday = dayStr === today;
              const completedCount = list.filter((task) => task.is_completed).length;
              return (
                <section key={dayStr} aria-label={formatDisplayDate(dayStr, "EEEE, d MMMM yyyy")}>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <h2
                      className={cn(
                        "text-sm font-semibold",
                        isToday ? "text-accent" : "text-ink",
                      )}
                    >
                      {formatDisplayDate(dayStr, "EEE, d MMM yyyy")}
                      {isToday ? " · Today" : ""}
                    </h2>
                    <span className="text-xs text-ink-faint">
                      {completedCount} of {list.length} complete
                    </span>
                  </div>
                  <div className="space-y-2">
                    {list.map((task) => (
                      <TaskItem key={task.id} {...itemProps(task, { draggable: false })} />
                    ))}
                  </div>
                </section>
              );
            })
          )}
        </div>
      ) : null}

      {taskModal ? (
        <TaskFormModal
          open
          onClose={() => setTaskModal(null)}
          task={taskModal.task}
          defaultDate={taskModal.date}
          today={today}
          goals={goals}
          subjects={subjects}
          topics={topics}
          onSaved={() => router.refresh()}
        />
      ) : null}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (deletePending ? null : setDeleteTarget(null))}
        onConfirm={confirmDelete}
        loading={deletePending}
        title={deleteTarget ? `Delete "${deleteTarget.title}"?` : "Delete task?"}
        description={
          isSeriesParentDelete
            ? "This removes the repeating task and its pending future occurrences. Completed occurrences stay in your history."
            : "This deletes the task. Other tasks and their history are not changed."
        }
        confirmLabel="Delete task"
      />

      <Modal
        open={Boolean(suggestion)}
        onClose={applyPending ? () => {} : () => setSuggestion(null)}
        title="Suggested new dates"
        description="Review the suggestion before anything is saved."
        className="max-w-2xl"
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => setSuggestion(null)}
              disabled={applyPending}
            >
              Cancel
            </Button>
            <Button
              onClick={applySuggestion}
              loading={applyPending}
              disabled={!suggestion || suggestion.moves.length === 0 || applyPending}
            >
              {applyPending
                ? "Applying…"
                : `Apply ${suggestion?.moves.length ?? 0} ${
                    suggestion?.moves.length === 1 ? "move" : "moves"
                  }`}
            </Button>
          </>
        }
      >
        {suggestion ? (
          <div className="space-y-4">
            <p className="text-sm leading-relaxed text-ink-muted">
              Based on {formatMinutes(suggestion.dailyMinutes)} per study day on{" "}
              {studyDayNames(suggestion.studyDays)}. Pending tasks already planned on a day use
              part of its space, so no day is overloaded.
            </p>
            {suggestion.usedDefaultDailyHours ? (
              <p className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
                Your profile has no daily study hours, so this suggestion uses{" "}
                {formatMinutes(DEFAULT_DAILY_MINUTES)} per study day. Set your daily hours in
                Settings to change this.
              </p>
            ) : null}
            {suggestion.moves.length > 0 ? (
              <ul className="scrollbar-slim max-h-72 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                {suggestion.moves.map((move) => (
                  <li
                    key={move.id}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 basis-48 truncate text-ink" title={move.title}>
                      {move.title}
                    </span>
                    <span className="text-xs text-ink-muted">
                      {formatDisplayDate(move.from, "d MMM")} to{" "}
                      <span className="font-medium text-accent">
                        {formatDisplayDate(move.to, "EEE, d MMM")}
                      </span>{" "}
                      · {formatMinutes(move.estimated_minutes)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            {suggestion.unplaced.length > 0 ? (
              <div className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-xs leading-relaxed text-rose-100">
                <p className="font-medium">
                  No room found within 60 days for {suggestion.unplaced.length}{" "}
                  {suggestion.unplaced.length === 1 ? "task" : "tasks"}:
                </p>
                <ul className="mt-1 list-disc pl-4">
                  {suggestion.unplaced.map((task) => (
                    <li key={task.id}>{task.title}</li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
