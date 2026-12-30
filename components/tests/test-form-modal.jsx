"use client";

import { useId, useRef, useState, useTransition } from "react";
import { Plus, X } from "lucide-react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { createTest, updateTest } from "@/app/actions/tests";
import { testCreateSchema, testUpdateSchema } from "@/lib/validation/tests";
import { fieldErrors } from "@/lib/validation/helpers";
import { MAX_SUBJECT_SCORES, TEST_CATEGORIES } from "@/lib/tests/constants";

const CUSTOM_SUBJECT = "__custom__";

function newRow() {
  return {
    key: Math.random().toString(36).slice(2),
    subject_id: "",
    subject_name: "",
    total_marks: "",
    obtained_marks: "",
    correct_answers: "0",
    incorrect_answers: "0",
    unattempted: "0",
  };
}

function buildInitial(test, today, scores) {
  if (test) {
    return {
      name: test.name ?? "",
      category: test.category ?? "full_length",
      goal_id: test.goal_id ?? "",
      subject_id: test.subject_id ?? "",
      test_date: test.test_date ?? today,
      total_marks: test.total_marks ?? "",
      obtained_marks: test.obtained_marks ?? "",
      correct_answers: test.correct_answers ?? "0",
      incorrect_answers: test.incorrect_answers ?? "0",
      unattempted: test.unattempted ?? "0",
      time_taken_minutes: test.time_taken_minutes != null ? String(test.time_taken_minutes) : "",
      rank: test.rank ?? "",
      percentile: test.percentile ?? "",
      source: test.source ?? "",
      remarks: test.remarks ?? "",
      scores: (scores ?? [])
        .filter((row) => row.mock_test_id === test.id)
        .map((row) => ({
          key: Math.random().toString(36).slice(2),
          subject_id: row.subject_id || CUSTOM_SUBJECT,
          subject_name: row.subject_name || "",
          total_marks: String(row.total_marks ?? ""),
          obtained_marks: String(row.obtained_marks ?? ""),
          correct_answers: String(row.correct_answers ?? 0),
          incorrect_answers: String(row.incorrect_answers ?? 0),
          unattempted: String(row.unattempted ?? 0),
        })),
    };
  }
  return {
    name: test?.name ?? "",
    category: test?.category ?? "full_length",
    goal_id: test?.goal_id ?? "",
    subject_id: test?.subject_id ?? "",
    test_date: test?.test_date ?? today,
    total_marks: test ? String(test.total_marks ?? "") : "",
    obtained_marks: test ? String(test.obtained_marks ?? "") : "",
    correct_answers: test ? String(test.correct_answers ?? 0) : "0",
    incorrect_answers: test ? String(test.incorrect_answers ?? 0) : "0",
    unattempted: test ? String(test.unattempted ?? 0) : "0",
    time_taken_minutes: test?.time_taken_minutes != null ? String(test.time_taken_minutes) : "",
    rank: test?.rank != null ? String(test.rank) : "",
    percentile: test?.percentile != null ? String(test.percentile) : "",
    source: test?.source ?? "",
    remarks: test?.remarks ?? "",
    scores: (test ? scores.filter((row) => row.mock_test_id === test.id) : []).map((row) => ({
      key: Math.random().toString(36).slice(2),
      subject_id: row.subject_id || CUSTOM_SUBJECT,
      subject_name: row.subject_name || "",
      total_marks: String(row.total_marks ?? ""),
      obtained_marks: String(row.obtained_marks ?? ""),
      correct_answers: String(row.correct_answers ?? 0),
      incorrect_answers: String(row.incorrect_answers ?? 0),
      unattempted: String(row.unattempted ?? 0),
    })),
  };
}

function numOrNaN(value) {
  return value === "" ? NaN : Number(value);
}

function numOrNull(value) {
  return value === "" ? null : Number(value);
}

/** Convert the string form values into the numeric shape the schema expects. */
function toPayload(values) {
  return {
    name: values.name,
    category: values.category,
    goal_id: values.goal_id || "",
    subject_id: values.subject_id || "",
    test_date: values.test_date,
    total_marks: numOrNaN(values.total_marks),
    obtained_marks: numOrNaN(values.obtained_marks),
    correct_answers: numOrNaN(values.correct_answers),
    incorrect_answers: numOrNaN(values.incorrect_answers),
    unattempted: numOrNaN(values.unattempted),
    time_taken_minutes: numOrNull(values.time_taken_minutes),
    rank: numOrNull(values.rank),
    percentile: numOrNull(values.percentile),
    source: values.source,
    remarks: values.remarks,
    subject_scores: values.scores.map((row) => ({
      subject_id: row.subject_id === CUSTOM_SUBJECT ? "" : row.subject_id || "",
      subject_name: row.subject_name || "",
      total_marks: numOrNaN(row.total_marks),
      obtained_marks: numOrNaN(row.obtained_marks),
      correct_answers: numOrNaN(row.correct_answers),
      incorrect_answers: numOrNaN(row.incorrect_answers),
      unattempted: numOrNaN(row.unattempted),
    })),
  };
}

/** Record or edit one mock test, with an optional per-subject breakdown.
 * Rendered only while open so the form starts from fresh values each time.
 */
export default function TestFormModal({
  open,
  onClose,
  test = null,
  today,
  goals = [],
  subjects = [],
  scores = [],
  onSaved,
}) {
  const { toast } = useToast();
  const formId = useId();
  const mode = test ? "edit" : "create";
  const [values, setValues] = useState(() => buildInitial(test, today, scores));
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [pending, startTransition] = useTransition();
  const rowsRef = useRef(null);
  rowsRef.current = values.scores;

  const goalOptions = goals.filter(
    (goal) => goal.status !== "archived" || goal.id === test?.goal_id,
  );
  const subjectOptions = values.goal_id
    ? subjects.filter((subject) => subject.goal_id === values.goal_id)
    : subjects;

  function clearError(key) {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function update(field) {
    return (event) => {
      const { value } = event.target;
      setValues((prev) => ({ ...prev, [field]: value }));
      clearError(field);
    };
  }

  function changeGoal(event) {
    const nextGoal = event.target.value;
    const allowed = new Set(
      subjects.filter((subject) => subject.goal_id === nextGoal).map((subject) => subject.id),
    );
    setValues((prev) => ({
      ...prev,
      goal_id: nextGoal,
      subject_id: "",
      scores: prev.scores.map((row) =>
        row.subject_id && row.subject_id !== CUSTOM_SUBJECT && !allowed.has(row.subject_id)
          ? { ...row, subject_id: "", subject_name: "" }
          : row,
      ),
    }));
    clearError("goal_id");
    clearError("subject_id");
  }

  function addRow() {
    if (values.scores.length >= MAX_SUBJECT_SCORES) return;
    setValues((prev) => ({ ...prev, scores: [...prev.scores, newRow()] }));
    clearError("subject_scores");
  }

  function removeRow(key) {
    setValues((prev) => ({ ...prev, scores: prev.scores.filter((row) => row.key !== key) }));
  }

  function updateRow(key, field) {
    return (event) => {
      const { value } = event.target;
      setValues((prev) => ({
        ...prev,
        scores: prev.scores.map((row) => (row.key === key ? { ...row, [field]: value } : row)),
      }));
    };
  }

  function onSubmit(event) {
    event.preventDefault();
    if (pending) return;

    const payload = toPayload(values);
    const parsed =
      mode === "edit"
        ? testUpdateSchema.safeParse({ id: test.id, ...payload })
        : testCreateSchema.safeParse(payload);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setFormError(parsed.error.issues[0]?.message || "Check the highlighted fields.");
      return;
    }
    setErrors({});
    setFormError("");

    startTransition(async () => {
      try {
        const result =
          mode === "edit"
            ? await updateTest(parsed.data)
            : await createTest(parsed.data);
        if (!result.ok) {
          setFormError(result.error || result.message || "Could not save the test.");
          return;
        }
        toast.success(mode === "edit" ? "Test updated." : "Test saved.");
        onSaved?.();
        onClose?.();
      } catch (err) {
        setFormError("Could not save the test.");
      }
    });
  }

  return (
    <Modal
      open={open}
      onClose={pending ? () => {} : onClose}
      title={mode === "edit" ? "Edit test" : "Record a mock test"}
      description={
        mode === "edit"
          ? "Change the test details, marks or subject breakdown."
          : "Add marks and answer counts. Score, accuracy and attempt rate are calculated for you."
      }
      className="max-w-3xl"
      footer={<>
        <Button variant="secondary" onClick={onClose} disabled={pending}>Cancel</Button>
        <Button type="submit" form={formId} loading={pending}>
          {pending ? "Saving…" : mode === "edit" ? "Save changes" : "Save test"}
        </Button>
      </>}
    >
      <form id={formId} onSubmit={onSubmit} className="space-y-4">
        {formError ? (
          <p role="alert" className="mb-2 text-sm text-bad">{formError}</p>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Test name" htmlFor="test-name" error={errors.name}>
            <Input
              id="test-name"
              data-autofocus
              value={values.name}
              onChange={update("name")}
              placeholder="For example: Mock test 4 - full syllabus"
              maxLength={120}
              aria-invalid={errors.name ? "true" : undefined}
              aria-describedby={errors.name ? "test-name-error" : undefined}
              disabled={pending}
              required
            />
          </Field>

          <Field label="Test category" htmlFor="test-category" error={errors.category}>
            <Select
              id="test-category"
              value={values.category}
              onChange={update("category")}
              aria-invalid={errors.category ? "true" : undefined}
              aria-describedby={errors.category ? "test-category-error" : undefined}
              disabled={pending}
            >
              {TEST_CATEGORIES.map((category) => (
                <option key={category.value} value={category.value}>
                  {category.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Date" htmlFor="test-date" error={errors.test_date}>
            <Input
              id="test-date"
              type="date"
              value={values.test_date}
              onChange={update("test_date")}
              aria-invalid={errors.test_date ? "true" : undefined}
              aria-describedby={errors.test_date ? "test-date-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field label="Goal" htmlFor="test-goal" optional error={errors.goal_id}>
            <Select
              id="test-goal"
              value={values.goal_id}
              onChange={changeGoal}
              aria-invalid={errors.goal_id ? "true" : undefined}
              aria-describedby={errors.goal_id ? "test-goal-error" : undefined}
              disabled={pending}
            >
              <option value="">No goal</option>
              {goalOptions.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                  {goal.status === "archived" ? " (archived)" : ""}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Subject"
            htmlFor="test-subject"
            optional
            error={errors.subject_id}
            hint="For a subject test, pick that subject. It is also used in subject-wise charts."
          >
            <Select
              id="test-subject"
              value={values.subject_id}
              onChange={update("subject_id")}
              aria-invalid={errors.subject_id ? "true" : undefined}
              aria-describedby={errors.subject_id ? "test-subject-error" : "test-subject-hint"}
              disabled={pending}
            >
              <option value="">No single subject</option>
              {subjectOptions.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </Select>
          </Field>

          <Field label="Source" htmlFor="test-source" optional error={errors.source}>
            <Input
              id="test-source"
              value={values.source}
              onChange={update("source")}
              placeholder="For example: Test series book 2"
              maxLength={200}
              disabled={pending}
            />
          </Field>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Total marks" htmlFor="test-total" error={errors.total_marks}>
            <Input
              id="test-total"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={values.total_marks}
              onChange={update("total_marks")}
              aria-invalid={errors.total_marks ? "true" : undefined}
              aria-describedby={errors.total_marks ? "test-total-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field label="Obtained marks" htmlFor="test-obtained" error={errors.obtained_marks}>
            <Input
              id="test-obtained"
              type="number"
              inputMode="decimal"
              min="0"
              step="0.01"
              value={values.obtained_marks}
              onChange={update("obtained_marks")}
              aria-invalid={errors.obtained_marks ? "true" : undefined}
              aria-describedby={errors.obtained_marks ? "test-obtained-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field label="Time taken (minutes)" htmlFor="test-time" optional error={errors.time_taken_minutes}>
            <Input
              id="test-time"
              type="number"
              inputMode="numeric"
              min="0"
              max="1440"
              step="1"
              value={values.time_taken_minutes}
              onChange={update("time_taken_minutes")}
              disabled={pending}
            />
          </Field>

          <Field label="Correct answers" htmlFor="test-correct" error={errors.correct_answers}>
            <Input
              id="test-correct"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={values.correct_answers}
              onChange={update("correct_answers")}
              aria-invalid={errors.correct_answers ? "true" : undefined}
              aria-describedby={errors.correct_answers ? "test-correct-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field label="Incorrect answers" htmlFor="test-incorrect" error={errors.incorrect_answers}>
            <Input
              id="test-incorrect"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={values.incorrect_answers}
              onChange={update("incorrect_answers")}
              aria-invalid={errors.incorrect_answers ? "true" : undefined}
              aria-describedby={errors.incorrect_answers ? "test-incorrect-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field label="Unattempted questions" htmlFor="test-unattempted" error={errors.unattempted}>
            <Input
              id="test-unattempted"
              type="number"
              inputMode="numeric"
              min="0"
              step="1"
              value={values.unattempted}
              onChange={update("unattempted")}
              aria-invalid={errors.unattempted ? "true" : undefined}
              aria-describedby={errors.unattempted ? "test-unattempted-error" : undefined}
              disabled={pending}
            />
          </Field>

          <Field label="Rank" htmlFor="test-rank" optional error={errors.rank}>
            <Input
              id="test-rank"
              type="number"
              inputMode="numeric"
              min="1"
              step="1"
              value={values.rank}
              onChange={update("rank")}
              disabled={pending}
            />
          </Field>

          <Field label="Percentile" htmlFor="test-percentile" optional error={errors.percentile}>
            <Input
              id="test-percentile"
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              step="0.01"
              value={values.percentile}
              onChange={update("percentile")}
              disabled={pending}
            />
          </Field>
        </div>

        <div className="rounded-xl border border-line bg-panel-2/40 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-ink">
                Subject breakdown{" "}
                <span className="font-normal text-ink-faint">(optional)</span>
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                Add one row for each subject in a full-length or custom test. Subject-wise charts use
                these rows. Leave empty for a single-subject test.
              </p>
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={addRow}
              disabled={pending || values.scores.length >= MAX_SUBJECT_SCORES}
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add subject row
            </Button>
          </div>
          {values.scores.length > 0 ? (
            <div className="mt-3 space-y-2">
              {values.scores.map((row, index) => {
                const isCustom = row.subject_id === CUSTOM_SUBJECT;
                return (
                  <div
                    key={row.key}
                    className="grid gap-2 rounded-lg border border-line bg-panel/60 p-2.5 sm:grid-cols-12"
                  >
                    <div className="sm:col-span-4">
                      <label htmlFor={`score-subject-${row.key}`} className="sr-only">
                        Subject {index + 1}
                      </label>
                      <Select
                        id={`score-subject-${row.key}`}
                        value={row.subject_id}
                        onChange={updateRow(row.key, "subject_id")}
                        disabled={pending}
                      >
                        <option value="">Pick a subject</option>
                        {subjectOptions.map((subject) => (
                          <option key={subject.id} value={subject.id}>
                            {subject.name}
                          </option>
                        ))}
                        <option value={CUSTOM_SUBJECT}>Other (type a name)</option>
                      </Select>
                      {isCustom ? (
                        <>
                          <label htmlFor={`score-name-${row.key}`} className="sr-only">
                            Subject name {index + 1}
                          </label>
                          <Input
                            id={`score-name-${row.key}`}
                            className="mt-2"
                            value={row.subject_name}
                            onChange={updateRow(row.key, "subject_name")}
                            placeholder="Subject name"
                            maxLength={80}
                            disabled={pending}
                          />
                        </>
                      ) : null}
                    </div>
                    <div className="grid grid-cols-5 gap-2 sm:col-span-8">
                      {[
                        { field: "total_marks", label: "Total", step: "0.01" },
                        { field: "obtained_marks", label: "Marks", step: "0.01" },
                        { field: "correct_answers", label: "Correct", step: "1" },
                        { field: "incorrect_answers", label: "Wrong", step: "1" },
                        { field: "unattempted", label: "Skipped", step: "1" },
                      ].map((input) => (
                        <div key={input.field}>
                          <label
                            htmlFor={`score-${input.field}-${row.key}`}
                            className="mb-1 block text-[11px] text-ink-faint"
                          >
                            {input.label}
                          </label>
                          <Input
                            id={`score-${input.field}-${row.key}`}
                            type="number"
                            inputMode={input.step === "1" ? "numeric" : "decimal"}
                            min="0"
                            step={input.step}
                            value={row[input.field]}
                            onChange={updateRow(row.key, input.field)}
                            disabled={pending}
                          />
                        </div>
                      ))}
                    </div>
                    <div className="flex justify-end sm:col-span-12">
                      <button
                        type="button"
                        onClick={() => removeRow(row.key)}
                        disabled={pending}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-ink-muted transition-colors hover:bg-panel-2 hover:text-bad focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Remove
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : null}
        </div>

        <Field label="Personal remarks" htmlFor="test-remarks" optional error={errors.remarks}>
          <Textarea
            id="test-remarks"
            rows={2}
            value={values.remarks}
            onChange={update("remarks")}
            placeholder="What went well? What should you fix before the next test?"
            disabled={pending}
          />
        </Field>

        <p className="text-xs leading-relaxed text-ink-faint">
          Score %, accuracy %, attempt rate and marks lost are calculated from these values. They are
          not stored twice.
        </p>
      </form>
    </Modal>
  );
}
