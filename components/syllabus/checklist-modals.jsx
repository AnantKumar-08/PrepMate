"use client";

import { useEffect, useState } from "react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Textarea from "@/components/ui/textarea";

function levelOptions() {
  return (
    <>
      <option value="">Not set</option>
      {[1, 2, 3, 4, 5].map((level) => (
        <option key={level} value={level}>
          {level}
        </option>
      ))}
    </>
  );
}

/** Add or rename a subject. */
export function SubjectModal({ open, onClose, initial, onSave }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? "");
    setError("");
  }, [open, initial]);

  function submit(event) {
    event.preventDefault();
    const value = name.trim();
    if (!value) {
      setError("Enter a subject name.");
      return;
    }
    const result = onSave(value);
    if (result?.error) {
      setError(result.error);
      return;
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? "Rename subject" : "Add subject"}
      className="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="subject-modal-form">
            {initial ? "Save name" : "Add subject"}
          </Button>
        </>
      }
    >
      <form id="subject-modal-form" onSubmit={submit} className="space-y-3">
        <Field label="Subject name" htmlFor="subject-name" error={error}>
          <Input
            id="subject-name"
            data-autofocus
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError("");
            }}
            maxLength={200}
            placeholder="For example, Quantitative Aptitude"
            aria-invalid={error ? true : undefined}
          />
        </Field>
      </form>
    </Modal>
  );
}

/** Add or rename a chapter inside a subject. */
export function ChapterModal({ open, onClose, initial, onSave }) {
  const [name, setName] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setName(initial?.name ?? "");
    setError("");
  }, [open, initial]);

  function submit(event) {
    event.preventDefault();
    const value = name.trim();
    if (!value) {
      setError("Enter a chapter name.");
      return;
    }
    const result = onSave(value);
    if (result?.error) {
      setError(result.error);
      return;
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? "Rename chapter" : "Add chapter"}
      description="Chapters group topics inside one subject. Units and modules can be chapters too."
      className="max-w-md"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="chapter-modal-form">
            {initial ? "Save name" : "Add chapter"}
          </Button>
        </>
      }
    >
      <form id="chapter-modal-form" onSubmit={submit} className="space-y-3">
        <Field label="Chapter name" htmlFor="chapter-name" error={error}>
          <Input
            id="chapter-name"
            data-autofocus
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError("");
            }}
            maxLength={200}
            placeholder="For example, Unit 1: Arithmetic"
            aria-invalid={error ? true : undefined}
          />
        </Field>
      </form>
    </Modal>
  );
}

const EMPTY_TOPIC = {
  name: "",
  subtopics: [],
  weightage: "",
  importance: null,
  difficulty: null,
};

/** Add or edit a topic: name, subtopics, weightage, importance and difficulty. */
export function TopicModal({ open, onClose, initial, onSave }) {
  const [name, setName] = useState("");
  const [subtopics, setSubtopics] = useState("");
  const [weightage, setWeightage] = useState("");
  const [importance, setImportance] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    const source = initial ?? EMPTY_TOPIC;
    setName(source.name ?? "");
    setSubtopics((source.subtopics ?? []).join("\n"));
    setWeightage(source.weightage ?? "");
    setImportance(source.importance == null ? "" : String(source.importance));
    setDifficulty(source.difficulty == null ? "" : String(source.difficulty));
    setError("");
  }, [open, initial]);

  function submit(event) {
    event.preventDefault();
    const value = name.trim();
    if (!value) {
      setError("Enter a topic name.");
      return;
    }
    const lines = subtopics
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    if (lines.length > 40) {
      setError("Use 40 subtopics or fewer.");
      return;
    }
    const result = onSave({
      name: value,
      subtopics: lines,
      weightage: weightage.replace(/\s+/g, " ").trim(),
      importance: importance === "" ? null : Number(importance),
      difficulty: difficulty === "" ? null : Number(difficulty),
      uncertain: Boolean(initial?.uncertain),
      selected: initial ? Boolean(initial.selected) : true,
    });
    if (result?.error) {
      setError(result.error);
      return;
    }
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={initial ? "Edit topic" : "Add topic"}
      className="max-w-lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="topic-modal-form">
            {initial ? "Save topic" : "Add topic"}
          </Button>
        </>
      }
    >
      <form id="topic-modal-form" onSubmit={submit} className="space-y-3.5">
        <Field label="Topic name" htmlFor="topic-name" error={error}>
          <Input
            id="topic-name"
            data-autofocus
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (error) setError("");
            }}
            maxLength={200}
            placeholder="For example, Percentages"
            aria-invalid={error ? true : undefined}
          />
        </Field>

        <Field
          label="Subtopics"
          htmlFor="topic-subtopics"
          optional
          hint="One subtopic per line."
        >
          <Textarea
            id="topic-subtopics"
            rows={4}
            value={subtopics}
            onChange={(event) => setSubtopics(event.target.value)}
            placeholder={"Basic concepts\nPercentage increase\nPercentage decrease"}
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Weightage" htmlFor="topic-weightage" optional>
            <Input
              id="topic-weightage"
              value={weightage}
              onChange={(event) => setWeightage(event.target.value)}
              maxLength={80}
              placeholder="20 marks"
            />
          </Field>
          <Field label="Importance" htmlFor="topic-importance" optional hint="1 low, 5 high">
            <Select
              id="topic-importance"
              value={importance}
              onChange={(event) => setImportance(event.target.value)}
            >
              {levelOptions()}
            </Select>
          </Field>
          <Field label="Difficulty" htmlFor="topic-difficulty" optional hint="1 easy, 5 hard">
            <Select
              id="topic-difficulty"
              value={difficulty}
              onChange={(event) => setDifficulty(event.target.value)}
            >
              {levelOptions()}
            </Select>
          </Field>
        </div>
      </form>
    </Modal>
  );
}
