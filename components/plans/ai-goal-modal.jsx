"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { addDays } from "date-fns";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { createGoalFromSyllabus } from "@/app/actions/plans";
import { aiGoalSchema } from "@/lib/validation/plans";
import { fieldErrors } from "@/lib/validation/helpers";
import { PREPARATION_LEVEL_LABELS, PREPARATION_LEVEL_VALUES } from "@/lib/plans/feasibility";
import { formatDisplayDate, parseDateOnly, toDateString } from "@/lib/goals/duration";

const PRIORITY_OPTIONS = [
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

function dateAfterToday(today, days) {
  const start = parseDateOnly(today);
  if (!start) return "";
  return toDateString(addDays(start, days));
}

/**
 * Mode 2: AI-assisted goal creation. The student enters the goal basics and
 * picks an approved syllabus. The goal and its topics are saved now; the AI
 * plan itself stays a proposal until it is approved on the next screen.
 */
export default function AiGoalModal({
  open,
  onClose,
  syllabuses = [],
  today,
  defaultLevel = "",
}) {
  const router = useRouter();
  const { toast } = useToast();
  const formId = useId();

  const [title, setTitle] = useState("");
  const [examName, setExamName] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [deadline, setDeadline] = useState(() => dateAfterToday(today, 30));
  const [priority, setPriority] = useState("medium");
  const [level, setLevel] = useState(
    PREPARATION_LEVEL_VALUES.includes(defaultLevel) ? defaultLevel : "beginner",
  );
  const [syllabusId, setSyllabusId] = useState(syllabuses[0]?.id ?? "");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();

  const selectedSyllabus = syllabuses.find((item) => item.id === syllabusId) ?? null;

  function clearError(key) {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;
    setFormError("");
    setErrors({});

    const parsed = aiGoalSchema.safeParse({
      title,
      exam_name: examName,
      start_date: startDate,
      deadline,
      priority,
      preparation_level: level,
      syllabus_id: syllabusId,
    });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }

    startTransition(async () => {
      try {
        const result = await createGoalFromSyllabus(parsed.data);
        if (!result?.ok) {
          setFormError(result?.message || "Could not create the goal. Try again.");
          if (result?.errors) setErrors(result.errors);
          return;
        }
        toast.success("Goal created", result.message);
        onClose?.();
        router.push(`/planner/plan?goal=${result.goalId}`);
        router.refresh();
      } catch {
        setFormError("Could not create the goal. Try again in a moment.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title="New goal with AI"
      description="Enter the goal basics and pick a syllabus. Next, PrepTrack checks your time and asks the AI for a plan proposal."
      className="max-w-2xl"
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={pending}
            disabled={syllabuses.length === 0}
          >
            {pending ? "Creating goal…" : "Create goal and continue"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={onSubmit} noValidate className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-sm leading-relaxed text-rose-200"
          >
            {formError}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Goal title" htmlFor="ai-goal-title" error={errors.title} className="sm:col-span-2">
            <Input
              id="ai-goal-title"
              data-autofocus
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                clearError("title");
              }}
              placeholder="For example: Prepare for GATE 2027"
              maxLength={120}
              disabled={pending}
              aria-invalid={errors.title ? "true" : undefined}
            />
          </Field>

          <Field
            label="Examination or academic target"
            htmlFor="ai-goal-exam"
            optional
            error={errors.exam_name}
          >
            <Input
              id="ai-goal-exam"
              value={examName}
              onChange={(event) => {
                setExamName(event.target.value);
                clearError("exam_name");
              }}
              placeholder="For example: GATE, CAT, semester exams"
              maxLength={120}
              disabled={pending}
            />
          </Field>

          <Field label="Priority" htmlFor="ai-goal-priority">
            <Select
              id="ai-goal-priority"
              value={priority}
              onChange={(event) => setPriority(event.target.value)}
              disabled={pending}
            >
              {PRIORITY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Start date" htmlFor="ai-goal-start" error={errors.start_date}>
            <Input
              id="ai-goal-start"
              type="date"
              value={startDate}
              onChange={(event) => {
                setStartDate(event.target.value);
                clearError("start_date");
                clearError("deadline");
              }}
              disabled={pending}
              aria-invalid={errors.start_date ? "true" : undefined}
            />
          </Field>

          <Field
            label="Target deadline"
            htmlFor="ai-goal-deadline"
            error={errors.deadline}
            hint="The plan aims to finish by this date."
          >
            <Input
              id="ai-goal-deadline"
              type="date"
              value={deadline}
              min={startDate || today}
              onChange={(event) => {
                setDeadline(event.target.value);
                clearError("deadline");
              }}
              disabled={pending}
              aria-invalid={errors.deadline ? "true" : undefined}
            />
          </Field>

          <Field label="Current preparation level" htmlFor="ai-goal-level" className="sm:col-span-2">
            <Select
              id="ai-goal-level"
              value={level}
              onChange={(event) => setLevel(event.target.value)}
              disabled={pending}
            >
              {PREPARATION_LEVEL_VALUES.map((value) => (
                <option key={value} value={value}>
                  {PREPARATION_LEVEL_LABELS[value]}
                </option>
              ))}
            </Select>
          </Field>
        </div>

        <div className="rounded-xl border border-line bg-panel-2/40 p-4">
          <Field
            label="Syllabus for this goal"
            htmlFor="ai-goal-syllabus"
            error={errors.syllabus_id}
            hint="The approved topics you selected in this syllabus become the goal's topics."
          >
            <Select
              id="ai-goal-syllabus"
              value={syllabusId}
              onChange={(event) => {
                setSyllabusId(event.target.value);
                clearError("syllabus_id");
              }}
              disabled={pending || syllabuses.length === 0}
            >
              {syllabuses.length === 0 ? (
                <option value="">No approved syllabus yet</option>
              ) : (
                syllabuses.map((syllabus) => (
                  <option key={syllabus.id} value={syllabus.id}>
                    {syllabus.title} ({syllabus.topicCount}{" "}
                    {syllabus.topicCount === 1 ? "topic" : "topics"})
                  </option>
                ))
              )}
            </Select>
          </Field>

          {selectedSyllabus ? (
            <div className="mt-3">
              <p className="text-xs text-ink-faint">
                Topics that will be added to the goal ({selectedSyllabus.topicCount}):
              </p>
              <ul className="scrollbar-slim mt-2 max-h-36 space-y-1 overflow-y-auto pr-1 text-xs text-ink-muted">
                {selectedSyllabus.topics.map((topic) => (
                  <li key={topic.id} className="flex flex-wrap items-baseline gap-x-1.5">
                    <span className="font-medium text-ink">{topic.name}</span>
                    <span className="text-ink-faint">
                      {topic.subjectName}
                      {topic.chapterName ? ` · ${topic.chapterName}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {syllabuses.length === 0 ? (
            <div className="mt-3 rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-3 text-xs leading-relaxed text-amber-100">
              <p className="font-medium">No approved syllabus with selected topics yet</p>
              <p className="mt-1">
                Upload a syllabus, select its topics and approve it first. Or create the goal
                manually, add subjects and topics, then generate a study plan from the goal page.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Link
                  href="/syllabus"
                  className="font-medium text-accent underline-offset-4 hover:underline"
                >
                  Open Syllabus Manager
                </Link>
                <Link
                  href="/goals"
                  className="font-medium text-accent underline-offset-4 hover:underline"
                >
                  Create a goal manually
                </Link>
              </div>
            </div>
          ) : null}
        </div>

        <p className="rounded-lg border border-line bg-panel-2/30 px-3.5 py-2.5 text-xs leading-relaxed text-ink-muted">
          <span className="font-medium text-ink">What happens next:</span> the goal is saved now
          with the selected syllabus topics. The study plan is a proposal; no tasks are added to
          your planner until you review and approve it. For example, the plan would aim to finish
          by {deadline ? formatDisplayDate(deadline, "d MMM yyyy") : "your target date"}.
        </p>
      </form>
    </Modal>
  );
}
