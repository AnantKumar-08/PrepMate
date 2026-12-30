"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, FilePlus2, FileText, Sparkles, Trash2, Upload } from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button, { buttonClass } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import EmptyState from "@/components/ui/empty-state";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Modal from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import UploadModal from "@/components/syllabus/upload-modal";
import { createBlankSyllabus, deleteSyllabus } from "@/app/actions/syllabus";
import { SYLLABUS_TABS, formatFileSize } from "@/lib/syllabus/constants";
import { cn } from "@/lib/utils";

const STATUS_LABELS = { draft: "Draft", approved: "Approved", archived: "Archived" };

export default function SyllabusManager({ syllabuses, goals, status, aiInfo }) {
  const router = useRouter();
  const { toast } = useToast();

  const [uploadOpen, setUploadOpen] = useState(false);
  const [blankOpen, setBlankOpen] = useState(false);
  const [blankTitle, setBlankTitle] = useState("");
  const [blankError, setBlankError] = useState("");
  const [blankPending, setBlankPending] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletePending, setDeletePending] = useState(false);

  const goalTitleById = new Map(goals.map((goal) => [goal.id, goal.title]));
  const totalCount = syllabuses.length;

  function openBlank() {
    setBlankTitle("");
    setBlankError("");
    setBlankOpen(true);
  }

  async function handleBlankSubmit(event) {
    event.preventDefault();
    if (blankPending) return;
    const value = blankTitle.trim();
    if (value.length < 2) {
      setBlankError("Enter a title of at least 2 characters.");
      return;
    }
    setBlankPending(true);
    try {
      const result = await createBlankSyllabus({ title: value });
      if (!result?.ok) {
        setBlankError(result?.errors?.title || result?.message || "Could not create the checklist.");
        return;
      }
      toast.success("Blank checklist created.", "Add subjects, chapters and topics next.");
      setBlankOpen(false);
      setBlankTitle("");
      router.push(`/syllabus/${result.id}`);
    } catch {
      setBlankError("Could not create the checklist. Try again in a moment.");
    } finally {
      setBlankPending(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deletePending) return;
    setDeletePending(true);
    try {
      const result = await deleteSyllabus({ id: deleteTarget.id });
      if (!result?.ok) {
        toast.error("Could not delete the syllabus", result?.message || "Try again.");
        return;
      }
      toast.success(result.message || "Syllabus deleted.");
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("Could not delete the syllabus", "Try again in a moment.");
    } finally {
      setDeletePending(false);
    }
  }

  return (
    <div>
      <PageHeader
        eyebrow="Syllabus"
        title="Syllabus Manager"
        description="Upload a syllabus PDF, review the extracted topics and approve the checklist. Approved topics become goal topics you can plan."
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={openBlank}>
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
              New blank checklist
            </Button>
            <Button size="sm" onClick={() => setUploadOpen(true)}>
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload PDF
            </Button>
          </>
        }
      />

      <div className="mb-5 flex flex-wrap gap-1.5" role="navigation" aria-label="Syllabus status">
        {SYLLABUS_TABS.map((tab) => {
          const active = tab.value === status;
          const href = tab.value === "all" ? "/syllabus" : `/syllabus?status=${tab.value}`;
          return (
            <Link
              key={tab.value}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60",
                active
                  ? "border-accent/40 bg-accent/10 font-medium text-accent"
                  : "border-line bg-panel/50 text-ink-muted hover:border-line-strong hover:text-ink",
              )}
            >
              {tab.label}
            </Link>
          );
        })}
      </div>

      {!aiInfo.configured ? (
        <div className="mb-5 flex items-start gap-3 rounded-xl border border-line bg-panel/50 px-4 py-3">
          <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-line bg-panel-2 text-accent">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
          <div className="text-xs leading-relaxed text-ink-muted">
            <p className="font-medium text-ink">AI analysis is not configured yet</p>
            <p className="mt-0.5">{aiInfo.message}</p>
            <p className="mt-0.5">
              PDF upload, text extraction and manual checklists still work. See SETUP.md section 10
              for AI provider setup.
            </p>
          </div>
        </div>
      ) : null}

      {totalCount === 0 ? (
        <EmptyState
          icon={FileText}
          title={status === "all" ? "No syllabuses yet" : `No ${status} syllabuses`}
          description={
            status === "all"
              ? "Upload a text-based PDF to extract subjects, chapters and topics. You can also create a blank checklist and add topics by hand."
              : "Choose another tab to see your other syllabuses."
          }
        >
          {status === "all" ? (
            <>
              <Button onClick={() => setUploadOpen(true)}>
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload PDF
              </Button>
              <Button variant="secondary" onClick={openBlank}>
                <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                New blank checklist
              </Button>
            </>
          ) : (
            <Link href="/syllabus" className={buttonClass({ variant: "secondary" })}>
              Show all syllabuses
            </Link>
          )}
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {syllabuses.map((item) => {
            const goalTitle = item.goal_id ? goalTitleById.get(item.goal_id) : null;
            const statusLabel = STATUS_LABELS[item.status] ?? item.status;
            const fileLine = item.source_file_name
              ? `${item.source_file_name}${item.source_file_size ? ` · ${formatFileSize(item.source_file_size)}` : ""}${
                  item.page_count
                    ? ` · ${item.page_count} ${item.page_count === 1 ? "page" : "pages"}`
                    : ""
                }`
              : "No PDF file (manual checklist)";
            return (
              <Card key={item.id} className="flex flex-col">
                <CardHeader>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle className="truncate" title={item.title}>
                        {item.title}
                      </CardTitle>
                      {item.exam_name ? (
                        <p className="mt-0.5 truncate text-xs text-ink-faint">{item.exam_name}</p>
                      ) : null}
                    </div>
                    <Badge variant={item.status === "approved" ? "success" : "warning"}>
                      {statusLabel}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex-1 space-y-2 text-xs leading-relaxed text-ink-muted">
                  <p className="flex items-center gap-1.5" title={fileLine}>
                    <FileText className="h-3.5 w-3.5 shrink-0 text-ink-faint" aria-hidden="true" />
                    <span className="truncate">{fileLine}</span>
                  </p>
                  <p>
                    {item.subjectCount} subjects · {item.chapterCount} chapters · {item.topicCount}{" "}
                    topics
                  </p>
                  {goalTitle ? (
                    <p className="truncate" title={goalTitle}>
                      Goal: {goalTitle}
                    </p>
                  ) : null}
                  {item.status !== "approved" ? (
                    <p className="text-ink-faint">
                      Open the checklist to review it and approve it before it can be used in a plan.
                    </p>
                  ) : null}
                </CardContent>
                <CardFooter className="justify-between">
                  <Link
                    href={`/syllabus/${item.id}`}
                    className={buttonClass({ variant: "primary", size: "sm" })}
                  >
                    {item.status === "approved" ? "Open checklist" : "Review"}
                  </Link>
                  <div className="flex items-center gap-1">
                    {item.source_file_path ? (
                      <a
                        href={`/api/syllabus/${item.id}/file`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={buttonClass({ variant: "ghost", size: "sm" })}
                        aria-label={`Preview PDF for ${item.title}`}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        Preview
                      </a>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Delete ${item.title}`}
                      title="Delete syllabus"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-faint transition-colors hover:bg-bad/10 hover:text-bad focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </CardFooter>
              </Card>
            );
          })}
        </div>
      )}

      {uploadOpen ? (
        <UploadModal open onClose={() => setUploadOpen(false)} goals={goals} />
      ) : null}

      <Modal
        open={blankOpen}
        onClose={blankPending ? () => {} : () => setBlankOpen(false)}
        title="New blank checklist"
        description="Use this when your PDF is scanned or when you prefer to type the topics yourself."
        className="max-w-md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setBlankOpen(false)} disabled={blankPending}>
              Cancel
            </Button>
            <Button type="submit" form="blank-syllabus-form" loading={blankPending}>
              Create checklist
            </Button>
          </>
        }
      >
        <form id="blank-syllabus-form" onSubmit={handleBlankSubmit} className="space-y-3">
          <Field label="Checklist title" htmlFor="blank-title" error={blankError}>
            <Input
              id="blank-title"
              data-autofocus
              value={blankTitle}
              onChange={(event) => {
                setBlankTitle(event.target.value);
                if (blankError) setBlankError("");
              }}
              maxLength={150}
              placeholder="For example, GATE 2027 syllabus"
              aria-invalid={blankError ? true : undefined}
            />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => (deletePending ? null : setDeleteTarget(null))}
        onConfirm={confirmDelete}
        loading={deletePending}
        title={deleteTarget ? `Delete "${deleteTarget.title}"?` : "Delete syllabus?"}
        description="This removes the uploaded syllabus, its private PDF file and its checklist. Your goals, tasks and completed study history stay. This cannot be undone."
        confirmLabel="Delete syllabus"
      />
    </div>
  );
}
