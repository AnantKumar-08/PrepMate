"use client";

import { Calendar, Clock, Copy, GripVertical, Pencil, Repeat, Trash2 } from "lucide-react";
import Badge from "@/components/ui/badge";
import Checkbox from "@/components/ui/checkbox";
import Button from "@/components/ui/button";
import {
  PRIORITY_BADGE,
  PRIORITY_LABELS,
  TASK_TYPE_BADGE,
  TASK_TYPE_LABELS,
  formatMinutes,
} from "@/lib/planner/constants";
import { describeRecurrence } from "@/lib/planner/recurrence";
import { daysOverdue } from "@/lib/planner/tasks";
import { formatDisplayDate } from "@/lib/goals/duration";
import { cn } from "@/lib/utils";

const actionClass =
  "rounded-md p-1.5 text-ink-faint transition-colors hover:bg-panel-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50";
const dangerActionClass =
  "rounded-md p-1.5 text-ink-faint transition-colors hover:bg-bad/10 hover:text-bad focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50";

export default function TaskItem({
  task,
  today,
  compact = false,
  showDate = false,
  draggable = false,
  dragging = false,
  busy = false,
  onToggle,
  onEdit,
  onDuplicate,
  onDelete,
  onMoveToday,
  onMoveTomorrow,
  onDragStart,
  onDragEnd,
}) {
  const overdue = daysOverdue(task, today);
  const recurrence =
    describeRecurrence(task.recurrence_rule) ||
    (task.recurrence_parent_id ? "Part of a repeating task" : null);
  const canDrag = draggable && !task.is_completed;
  const meta = [
    task.goal_title,
    task.subject_name,
    task.topic_name
      ? task.chapter_name
        ? `${task.chapter_name} / ${task.topic_name}`
        : task.topic_name
      : null,
  ].filter(Boolean);

  return (
    <div
      draggable={canDrag || undefined}
      onDragStart={
        canDrag
          ? (event) => {
              event.dataTransfer.effectAllowed = "move";
              event.dataTransfer.setData("text/plain", task.id);
              onDragStart?.(task.id);
            }
          : undefined
      }
      onDragEnd={canDrag ? () => onDragEnd?.() : undefined}
      className={cn(
        "rounded-lg border bg-panel/70 transition-colors",
        compact ? "p-2.5" : "p-3",
        task.is_completed
          ? "border-line/70 opacity-80"
          : task.is_missed
            ? "border-bad/30"
            : "border-line hover:border-line-strong",
        canDrag && "cursor-grab active:cursor-grabbing",
        dragging && "opacity-50",
        busy && "opacity-60",
      )}
    >
      <div className="flex items-start gap-2">
        {canDrag ? (
          <GripVertical
            className="mt-0.5 h-4 w-4 shrink-0 text-ink-faint"
            aria-hidden="true"
            title="Drag to another day to reschedule"
          />
        ) : null}

        <Checkbox
          checked={Boolean(task.is_completed)}
          onChange={(event) => onToggle?.(task, event.target.checked)}
          aria-label={
            task.is_completed
              ? `Mark "${task.title}" as pending`
              : `Mark "${task.title}" as complete`
          }
          disabled={busy}
          className="mt-0.5"
        />

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
            <p
              className={cn(
                "text-sm font-medium leading-snug text-ink",
                task.is_completed && "text-ink-muted line-through",
              )}
            >
              {task.title}
            </p>
            {onEdit || onDuplicate || onDelete ? (
              <div className="flex shrink-0 items-center gap-0.5">
                {onEdit ? (
                  <button
                    type="button"
                    onClick={() => onEdit(task)}
                    disabled={busy}
                    aria-label={`Edit ${task.title}`}
                    title="Edit task"
                    className={actionClass}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
                {onDuplicate ? (
                  <button
                    type="button"
                    onClick={() => onDuplicate(task)}
                    disabled={busy}
                    aria-label={`Duplicate ${task.title}`}
                    title="Duplicate task"
                    className={actionClass}
                  >
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
                {onDelete ? (
                  <button
                    type="button"
                    onClick={() => onDelete(task)}
                    disabled={busy}
                    aria-label={`Delete ${task.title}`}
                    title="Delete task"
                    className={dangerActionClass}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
            <Badge variant={PRIORITY_BADGE[task.priority] ?? "neutral"}>
              {PRIORITY_LABELS[task.priority] ?? task.priority}
            </Badge>
            <Badge variant={TASK_TYPE_BADGE[task.task_type] ?? "neutral"}>
              {TASK_TYPE_LABELS[task.task_type] ?? task.task_type}
            </Badge>
            {task.is_missed ? (
              <Badge variant="danger">
                Missed
                {overdue > 0 ? ` by ${overdue} ${overdue === 1 ? "day" : "days"}` : ""}
              </Badge>
            ) : null}
            {task.is_completed ? <Badge variant="success">Complete</Badge> : null}
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-ink-faint" aria-hidden="true" />
              {formatMinutes(task.estimated_minutes)}
            </span>
            {task.actual_minutes != null && task.actual_minutes > 0 ? (
              <span className="text-ink-faint">Spent {formatMinutes(task.actual_minutes)}</span>
            ) : null}
            {showDate ? (
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                {formatDisplayDate(task.scheduled_date, "EEE, d MMM")}
              </span>
            ) : null}
            {recurrence ? (
              <span className="inline-flex items-center gap-1" title={recurrence}>
                <Repeat className="h-3 w-3 text-ink-faint" aria-hidden="true" />
                <span className="sr-only">{recurrence}</span>
                {!compact ? <span>{recurrence}</span> : null}
              </span>
            ) : null}
          </div>

          {meta.length > 0 ? (
            <p className="mt-1 truncate text-xs text-ink-faint" title={meta.join(" · ")}>
              {meta.join(" · ")}
            </p>
          ) : null}

          {task.is_missed && (onMoveToday || onMoveTomorrow) ? (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {onMoveToday ? (
                <Button variant="outline" size="sm" onClick={() => onMoveToday(task)} disabled={busy}>
                  Move to today
                </Button>
              ) : null}
              {onMoveTomorrow ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onMoveTomorrow(task)}
                  disabled={busy}
                >
                  Move to tomorrow
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
