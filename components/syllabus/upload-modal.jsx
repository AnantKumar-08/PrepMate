"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FileText, Trash2, Upload, X } from "lucide-react";
import Modal from "@/components/ui/modal";
import Button from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import Checkbox from "@/components/ui/checkbox";
import { useToast } from "@/components/ui/toast";
import { MAX_PDF_BYTES, MAX_PDF_MB, formatFileSize } from "@/lib/syllabus/constants";

function fileProblem(file) {
  if (!file) return "Pick a PDF file.";
  if (!/\.pdf$/i.test(file.name || "")) return "Only .pdf files are allowed.";
  const mime = (file.type || "").toLowerCase();
  if (mime && mime !== "application/pdf" && mime !== "application/x-pdf") {
    return "This file is not a PDF.";
  }
  if (!file.size) return "This file is empty.";
  if (file.size > MAX_PDF_BYTES) return `This file is larger than ${MAX_PDF_MB} MB.`;
  return null;
}

export default function UploadModal({ open, onClose, goals }) {
  const router = useRouter();
  const { toast } = useToast();
  const inputRef = useRef(null);
  const duplicateResolver = useRef(null);

  const [files, setFiles] = useState([]);
  const [title, setTitle] = useState("");
  const [goalId, setGoalId] = useState("");
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState("");
  const [errors, setErrors] = useState([]);
  const [pendingDuplicate, setPendingDuplicate] = useState(null);

  function addFiles(fileList) {
    const incoming = Array.from(fileList ?? []);
    if (incoming.length === 0) return;
    setErrors([]);
    setFiles((prev) => {
      const next = [...prev];
      for (const file of incoming) {
        const key = `${file.name}:${file.size}:${file.lastModified}:${next.length}`;
        if (next.length >= 10) break;
        const duplicate = next.some(
          (entry) =>
            entry.file.name === file.name &&
            entry.file.size === file.size &&
            entry.file.lastModified === file.lastModified,
        );
        if (!duplicate) next.push({ key, file });
      }
      return next;
    });
    // Reset the input so the same file can be picked again after removing it.
    if (inputRef.current) inputRef.current.value = "";
  }

  function removeFile(key) {
    setFiles((prev) => prev.filter((entry) => entry.key !== key));
  }

  function askDuplicate(info) {
    return new Promise((resolve) => {
      duplicateResolver.current = resolve;
      setPendingDuplicate(info);
    });
  }

  function answerDuplicate(choice) {
    const resolve = duplicateResolver.current;
    duplicateResolver.current = null;
    setPendingDuplicate(null);
    if (resolve) resolve(choice);
  }

  const problems = files.map((entry) => ({ key: entry.key, name: entry.file.name, problem: fileProblem(entry.file) }));
  const invalidCount = problems.filter((item) => item.problem).length;

  async function handleUpload() {
    if (busy) return;
    if (files.length === 0) {
      setErrors([{ name: "No file selected", message: "Pick at least one PDF file." }]);
      return;
    }
    if (invalidCount > 0) {
      setErrors(
        problems
          .filter((item) => item.problem)
          .map((item) => ({ name: item.name, message: item.problem })),
      );
      return;
    }

    const selected = [...files];
    setBusy(true);
    setErrors([]);
    const completed = [];
    const failures = [];

    for (const entry of selected) {
      setProgressLabel(`Uploading ${entry.file.name}…`);
      let replaceId = null;

      for (;;) {
        const form = new FormData();
        form.append("file", entry.file);
        if (selected.length === 1 && title.trim()) form.append("title", title.trim());
        if (goalId) form.append("goal_id", goalId);
        if (replaceId) {
          form.append("replace_id", replaceId);
          form.append("confirm_replace", "1");
        }

        let response;
        let data;
        try {
          response = await fetch("/api/syllabus/upload", { method: "POST", body: form });
          data = await response.json().catch(() => ({}));
        } catch {
          failures.push({
            key: entry.key,
            name: entry.file.name,
            message: "Network error. Check your connection and try again.",
          });
          break;
        }

        if (response.ok && data.ok) {
          completed.push({
            key: entry.key,
            id: data.syllabus.id,
            title: data.syllabus.title,
            reused: false,
            replaced: Boolean(data.replaced),
          });
          break;
        }

        if (response.status === 409 && data.code === "duplicate" && data.duplicate) {
          if (replaceId) {
            failures.push({
              key: entry.key,
              name: entry.file.name,
              message:
                "This PDF has the same text as another syllabus in your library. Delete or reuse that one instead.",
            });
            break;
          }
          const choice = await askDuplicate({
            name: entry.file.name,
            duplicate: data.duplicate,
          });
          if (choice === "reuse") {
            completed.push({
              key: entry.key,
              id: data.duplicate.id,
              title: data.duplicate.title,
              reused: true,
            });
            break;
          }
          if (choice === "replace") {
            replaceId = data.duplicate.id;
            continue;
          }
          failures.push({
            key: entry.key,
            name: entry.file.name,
            message: "Skipped. The same syllabus already exists.",
          });
          break;
        }

        failures.push({
          key: entry.key,
          name: entry.file.name,
          message: data.message || "Upload failed. Try again.",
        });
        break;
      }
    }

    setBusy(false);
    setProgressLabel("");

    if (failures.length === 0) {
      onClose();
      if (completed.length === 1) {
        const item = completed[0];
        if (item.reused) toast.info("Opened the existing syllabus.", item.title);
        else toast.success("PDF uploaded.", "Review the extracted text and analyze it with AI.");
        router.push(`/syllabus/${item.id}`);
      } else {
        toast.success(`${completed.length} PDFs uploaded.`, "Open each one to review and approve it.");
        router.refresh();
      }
      return;
    }

    if (completed.length > 0) {
      const doneKeys = new Set(completed.map((item) => item.key));
      setFiles((prev) => prev.filter((entry) => !doneKeys.has(entry.key)));
      toast.info(`${completed.length} uploaded, ${failures.length} failed.`);
      router.refresh();
    }
    setErrors(failures.map((item) => ({ name: item.name, message: item.message })));
  }

  const duplicate = pendingDuplicate?.duplicate;

  return (
    <Modal
      open={open}
      onClose={busy || pendingDuplicate ? () => {} : onClose}
      title={pendingDuplicate ? "Same syllabus already exists" : "Upload syllabus PDF"}
      description={
        pendingDuplicate
          ? undefined
          : `Pick one or more PDF files. The file is stored privately and its text is extracted on the server.`
      }
      className="max-w-xl"
      footer={
        pendingDuplicate ? (
          <>
            <Button variant="ghost" onClick={() => answerDuplicate("skip")}>
              Skip this file
            </Button>
            <Button variant="secondary" onClick={() => answerDuplicate("reuse")}>
              Use existing syllabus
            </Button>
            <Button variant="danger" onClick={() => answerDuplicate("replace")}>
              Replace existing
            </Button>
          </>
        ) : (
          <>
            <Button variant="secondary" onClick={onClose} disabled={busy}>
              Cancel
            </Button>
            <Button
              onClick={handleUpload}
              loading={busy}
              disabled={busy || files.length === 0 || invalidCount > 0}
            >
              {busy
                ? "Uploading…"
                : files.length > 1
                  ? `Upload ${files.length} PDFs`
                  : "Upload PDF"}
            </Button>
          </>
        )
      }
    >
      {pendingDuplicate ? (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-ink">
            <span className="font-medium">{pendingDuplicate.name}</span> has the same extracted text
            as an existing syllabus:
          </p>
          <div className="rounded-lg border border-line bg-panel-2/60 p-3.5">
            <p className="flex items-center gap-2 text-sm font-medium text-ink">
              <FileText className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              {duplicate?.title}
            </p>
            <p className="mt-1 text-xs text-ink-faint">
              {duplicate?.status === "approved" ? "Approved" : "Draft"}
              {duplicate?.exam_name ? ` · ${duplicate.exam_name}` : ""}
            </p>
          </div>
          <p className="text-sm leading-relaxed text-ink-muted">
            Use the existing checklist, or replace it with this upload. Replacing clears the old
            checklist and its file. Your goals, tasks and completed study history stay.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragOver(false);
              addFiles(event.dataTransfer.files);
            }}
            className={
              "rounded-xl border border-dashed px-4 py-6 text-center transition-colors " +
              (dragOver ? "border-accent/60 bg-accent/[0.06]" : "border-line bg-panel/40")
            }
          >
            <span className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-panel-2 text-accent">
              <Upload className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="text-sm text-ink">Drop PDF files here, or</p>
            <div className="mt-2">
              <Button variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
                Choose files
              </Button>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,application/pdf"
                multiple
                className="sr-only"
                onChange={(event) => addFiles(event.target.files)}
                aria-label="Choose PDF files"
              />
            </div>
            <p className="mt-3 text-xs leading-relaxed text-ink-faint">
              PDF only, up to {MAX_PDF_MB} MB each, up to 10 files at once. Scanned PDFs without
              selectable text are rejected because OCR is not available yet.
            </p>
          </div>

          {files.length > 0 ? (
            <ul className="divide-y divide-line rounded-lg border border-line">
              {files.map((entry) => {
                const problem = problems.find((item) => item.key === entry.key)?.problem;
                return (
                  <li key={entry.key} className="flex items-center gap-2 px-3 py-2">
                    <FileText className="h-4 w-4 shrink-0 text-ink-faint" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm text-ink" title={entry.file.name}>
                        {entry.file.name}
                      </p>
                      <p className={"text-xs " + (problem ? "text-bad" : "text-ink-faint")}>
                        {problem || formatFileSize(entry.file.size)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeFile(entry.key)}
                      disabled={busy}
                      aria-label={`Remove ${entry.file.name}`}
                      className="rounded-md p-1.5 text-ink-faint transition-colors hover:bg-panel-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-40"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}

          {files.length <= 1 ? (
            <Field
              label="Checklist title"
              htmlFor="upload-title"
              optional
              hint="Leave empty to use the file name. You can change it on the review screen."
            >
              <Input
                id="upload-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={150}
                placeholder="For example, GATE 2027 syllabus"
                disabled={busy}
              />
            </Field>
          ) : (
            <p className="text-xs text-ink-faint">
              Each PDF uses its own file name as the checklist title. You can change titles on the
              review screen.
            </p>
          )}

          <Field
            label="Link to a goal"
            htmlFor="upload-goal"
            optional
            hint="The goal is linked when you approve the syllabus. You can also change this later."
          >
            <Select
              id="upload-goal"
              value={goalId}
              onChange={(event) => setGoalId(event.target.value)}
              disabled={busy}
            >
              <option value="">No goal yet</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                  {goal.status !== "active" ? ` (${goal.status})` : ""}
                </option>
              ))}
            </Select>
          </Field>

          {busy && progressLabel ? (
            <p className="text-xs text-ink-muted" role="status">
              {progressLabel}
            </p>
          ) : null}

          {errors.length > 0 ? (
            <div
              role="alert"
              className="rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-3 text-xs leading-relaxed text-rose-100"
            >
              <p className="mb-1 font-medium text-rose-200">Some files were not uploaded:</p>
              <ul className="space-y-1.5">
                {errors.map((item, index) => (
                  <li key={`${item.name}-${index}`}>
                    <span className="font-medium">{item.name}:</span> {item.message}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </Modal>
  );
}
