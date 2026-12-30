"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Eye,
  FileText,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button, { buttonClass } from "@/components/ui/button";
import Checkbox from "@/components/ui/checkbox";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Select from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import SyllabusChecklist from "@/components/syllabus/syllabus-checklist";
import { ChapterModal, SubjectModal, TopicModal } from "@/components/syllabus/checklist-modals";
import { deleteSyllabus, saveSyllabus } from "@/app/actions/syllabus";
import {
  checklistStats,
  moveItem,
  newChecklistKey,
  setChapterSelected,
  setSubjectSelected,
  setTopicSelected,
  setTopicsSelected,
  toClientTree,
  toSavePayload,
  validateChecklistTree,
} from "@/lib/syllabus/checklist";
import { formatFileSize } from "@/lib/syllabus/constants";
import { formatDisplayDate } from "@/lib/goals/duration";

const GOAL_BADGE_CLASS =
  "inline-flex max-w-full items-center gap-1 rounded-md border border-line bg-transparent px-2 py-0.5 text-[11px] font-medium tracking-wide text-ink-muted transition-colors hover:border-accent/40 hover:text-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60";

export default function SyllabusReview({
  syllabus,
  tree: treeProp,
  goals,
  ai,
  textPreview,
  textLength,
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [tree, setTree] = useState(() => toClientTree(treeProp));
  const [title, setTitle] = useState(syllabus.title ?? "");
  const [examName, setExamName] = useState(syllabus.exam_name ?? "");
  const [goalId, setGoalId] = useState(syllabus.goal_id ?? "");

  const [consent, setConsent] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [reanalyzeOpen, setReanalyzeOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  const [subjectModal, setSubjectModal] = useState(null);
  const [chapterModal, setChapterModal] = useState(null);
  const [topicModal, setTopicModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // A server refresh (after save or AI analysis) replaces the local tree.
  useEffect(() => {
    setTree(toClientTree(treeProp));
  }, [treeProp]);

  useEffect(() => {
    setTitle(syllabus.title ?? "");
    setExamName(syllabus.exam_name ?? "");
    setGoalId(syllabus.goal_id ?? "");
  }, [syllabus.id, syllabus.updated_at, syllabus.title, syllabus.exam_name, syllabus.goal_id]);

  const stats = useMemo(() => checklistStats(tree), [tree]);
  const approved = syllabus.status === "approved";
  const hasText = textLength > 0;
  const linkedGoal = goals.find((goal) => goal.id === goalId) ?? null;
  const staleLinkedGoal =
    Boolean(syllabus.goal_id) && !goals.some((goal) => goal.id === syllabus.goal_id);

  function findSubject(subjectKey) {
    return tree.find((subject) => subject.key === subjectKey) ?? null;
  }

  // -------------------------------------------------------------------------
  // Add / edit / delete items
  // -------------------------------------------------------------------------

  function handleSaveSubject(name) {
    const editing = subjectModal?.subject ?? null;
    if (editing) {
      const duplicate = tree.some(
        (subject) =>
          subject.key !== editing.key && subject.name.trim().toLowerCase() === name.toLowerCase(),
      );
      if (duplicate) return { error: "A subject with that name already exists." };
      setTree((prev) =>
        prev.map((subject) => (subject.key === editing.key ? { ...subject, name } : subject)),
      );
      return null;
    }
    if (tree.some((subject) => subject.name.trim().toLowerCase() === name.toLowerCase())) {
      return { error: "A subject with that name already exists." };
    }
    setTree((prev) => [
      ...prev,
      { key: newChecklistKey("subject"), id: null, name, chapters: [] },
    ]);
    return null;
  }

  function handleSaveChapter(name) {
    const { subjectKey, chapter } = chapterModal ?? {};
    const subject = findSubject(subjectKey);
    if (!subject) return { error: "This subject no longer exists. Reload the page." };
    const chapters = subject.chapters ?? [];
    if (chapter) {
      if (
        chapters.some(
          (item) => item.key !== chapter.key && item.name.trim().toLowerCase() === name.toLowerCase(),
        )
      ) {
        return { error: "A chapter with that name already exists in this subject." };
      }
      setTree((prev) =>
        prev.map((item) =>
          item.key !== subjectKey
            ? item
            : {
                ...item,
                chapters: (item.chapters ?? []).map((current) =>
                  current.key === chapter.key ? { ...current, name } : current,
                ),
              },
        ),
      );
      return null;
    }
    if (chapters.some((item) => item.name.trim().toLowerCase() === name.toLowerCase())) {
      return { error: "A chapter with that name already exists in this subject." };
    }
    setTree((prev) =>
      prev.map((item) =>
        item.key !== subjectKey
          ? item
          : {
              ...item,
              chapters: [
                ...(item.chapters ?? []),
                { key: newChecklistKey("chapter"), id: null, name, topics: [] },
              ],
            },
      ),
    );
    return null;
  }

  function handleSaveTopic(payload) {
    const { subjectKey, chapterKey, topic } = topicModal ?? {};
    const subject = findSubject(subjectKey);
    const chapter = subject?.chapters.find((item) => item.key === chapterKey);
    if (!subject || !chapter) return { error: "This chapter no longer exists. Reload the page." };
    const topics = chapter.topics ?? [];
    if (
      topics.some(
        (item) =>
          item.key !== topic?.key && item.name.trim().toLowerCase() === payload.name.toLowerCase(),
      )
    ) {
      return { error: "A topic with that name already exists in this chapter." };
    }
    if (topic) {
      setTree((prev) =>
        prev.map((item) =>
          item.key !== subjectKey
            ? item
            : {
                ...item,
                chapters: (item.chapters ?? []).map((current) =>
                  current.key !== chapterKey
                    ? current
                    : {
                        ...current,
                        topics: (current.topics ?? []).map((existing) =>
                          existing.key === topic.key ? { ...existing, ...payload } : existing,
                        ),
                      },
                ),
              },
        ),
      );
      return null;
    }
    setTree((prev) =>
      prev.map((item) =>
        item.key !== subjectKey
          ? item
          : {
              ...item,
              chapters: (item.chapters ?? []).map((current) =>
                current.key !== chapterKey
                  ? current
                  : {
                      ...current,
                      topics: [
                        ...(current.topics ?? []),
                        { key: newChecklistKey("topic"), id: null, ...payload },
                      ],
                    },
              ),
            },
      ),
    );
    return null;
  }

  function confirmTreeDelete() {
    const target = deleteTarget;
    if (!target) return;
    setTree((prev) => {
      if (target.type === "subject") {
        return prev.filter((subject) => subject.key !== target.subjectKey);
      }
      if (target.type === "chapter") {
        return prev.map((subject) =>
          subject.key !== target.subjectKey
            ? subject
            : {
                ...subject,
                chapters: (subject.chapters ?? []).filter(
                  (chapter) => chapter.key !== target.chapterKey,
                ),
              },
        );
      }
      return prev.map((subject) =>
        subject.key !== target.subjectKey
          ? subject
          : {
              ...subject,
              chapters: (subject.chapters ?? []).map((chapter) =>
                chapter.key !== target.chapterKey
                  ? chapter
                  : {
                      ...chapter,
                      topics: (chapter.topics ?? []).filter(
                        (topic) => topic.key !== target.topicKey,
                      ),
                    },
              ),
            },
      );
    });
    setDeleteTarget(null);
  }

  // -------------------------------------------------------------------------
  // Selection and reorder
  // -------------------------------------------------------------------------

  function handleToggleTopic(subjectKey, chapterKey, topicKey, checked) {
    setTree((prev) => setTopicSelected(prev, subjectKey, chapterKey, topicKey, checked));
  }

  function handleToggleChapter(subjectKey, chapterKey, checked) {
    setTree((prev) => setChapterSelected(prev, subjectKey, chapterKey, checked));
  }

  function handleToggleSubject(subjectKey, checked) {
    setTree((prev) => setSubjectSelected(prev, subjectKey, checked));
  }

  function handleSelectAll(checked, topicKeys) {
    setTree((prev) => setTopicsSelected(prev, checked, topicKeys));
  }

  function handleReorderSubject(index, direction) {
    setTree((prev) => moveItem(prev, index, direction));
  }

  function handleReorderChapter(subjectKey, index, direction) {
    setTree((prev) =>
      prev.map((subject) =>
        subject.key !== subjectKey
          ? subject
          : { ...subject, chapters: moveItem(subject.chapters ?? [], index, direction) },
      ),
    );
  }

  function handleReorderTopic(subjectKey, chapterKey, index, direction) {
    setTree((prev) =>
      prev.map((subject) =>
        subject.key !== subjectKey
          ? subject
          : {
              ...subject,
              chapters: (subject.chapters ?? []).map((chapter) =>
                chapter.key !== chapterKey
                  ? chapter
                  : { ...chapter, topics: moveItem(chapter.topics ?? [], index, direction) },
              ),
            },
      ),
    );
  }

  // -------------------------------------------------------------------------
  // AI analysis
  // -------------------------------------------------------------------------

  async function runAnalyze() {
    if (analyzing) return;
    setAnalyzing(true);
    try {
      const response = await fetch("/api/syllabus/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: syllabus.id, consent: true }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) {
        toast.error("AI analysis failed", data.message || "Try again in a moment.", {
          duration: 8000,
        });
        return;
      }
      toast.success(
        "Checklist created from the PDF",
        `${data.counts.topics} topics in ${data.counts.subjects} subjects. Review and edit them before you approve.`,
      );
      setConsent(false);
      router.refresh();
    } catch {
      toast.error("AI analysis failed", "Check your connection and try again.");
    } finally {
      setAnalyzing(false);
    }
  }

  function requestAnalyze() {
    if (analyzing || !consent) return;
    if (tree.length > 0) {
      setReanalyzeOpen(true);
      return;
    }
    runAnalyze();
  }

  // -------------------------------------------------------------------------
  // Save / delete
  // -------------------------------------------------------------------------

  async function handleSave() {
    if (saving || analyzing) return;
    const localError = validateChecklistTree(tree);
    if (localError) {
      toast.error("Check the checklist", localError);
      return;
    }
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      toast.error("Check the title", "Enter a title of at least 2 characters.");
      return;
    }
    setSaving(true);
    try {
      const result = await saveSyllabus({
        id: syllabus.id,
        title: cleanTitle,
        exam_name: examName.trim(),
        goal_id: goalId || null,
        subjects: toSavePayload(tree),
      });
      if (!result?.ok) {
        toast.error("Could not save the syllabus", result?.message || "Try again.", {
          duration: 8000,
        });
        return;
      }
      if (result.warning) {
        toast.error("Syllabus saved, but the goal was not fully updated", result.warning, {
          duration: 9000,
        });
      } else {
        toast.success(result.message || "Syllabus approved.");
      }
      router.refresh();
    } catch {
      toast.error("Could not save the syllabus", "Try again in a moment.");
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteSyllabus() {
    if (deleting) return;
    setDeleting(true);
    try {
      const result = await deleteSyllabus({ id: syllabus.id });
      if (!result?.ok) {
        toast.error("Could not delete the syllabus", result?.message || "Try again.");
        return;
      }
      toast.success(result.message || "Syllabus deleted.");
      setDeleteOpen(false);
      router.push("/syllabus");
      router.refresh();
    } catch {
      toast.error("Could not delete the syllabus", "Try again in a moment.");
    } finally {
      setDeleting(false);
    }
  }

  const deleteTitle =
    deleteTarget?.type === "subject"
      ? `Remove "${deleteTarget.name}" and its chapters?`
      : deleteTarget?.type === "chapter"
        ? `Remove chapter "${deleteTarget.name}"?`
        : deleteTarget
          ? `Remove topic "${deleteTarget.name}"?`
          : "Remove item?";

  const deleteDescription =
    deleteTarget?.type === "subject"
      ? "This removes the subject, its chapters and their topics from the checklist. Goal topics that already have tasks are kept."
      : deleteTarget?.type === "chapter"
        ? "This removes the chapter and its topics from this checklist."
        : "This removes the topic from the checklist. A goal topic that already has tasks is kept.";

  return (
    <div>
      <Link
        href="/syllabus"
        className={buttonClass({ variant: "ghost", size: "sm", className: "mb-4 -ml-2" })}
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        Back to syllabuses
      </Link>

      <PageHeader
        eyebrow={syllabus.exam_name || "Syllabus"}
        title={syllabus.title}
        description={
          approved
            ? "This syllabus is approved. You can still edit the checklist and save changes."
            : "Review the extracted topics, edit them if needed, then approve the syllabus."
        }
        actions={
          <>
            {syllabus.has_file ? (
              <a
                href={`/api/syllabus/${syllabus.id}/file`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonClass({ variant: "secondary", size: "sm" })}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                Preview PDF
              </a>
            ) : null}
            <Button
              variant="ghost"
              size="sm"
              className="text-bad hover:bg-bad/10 hover:text-rose-300"
              onClick={() => setDeleteOpen(true)}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </Button>
          </>
        }
      />

      <div className="-mt-3 mb-6 flex flex-wrap items-center gap-2">
        <Badge variant={approved ? "success" : "warning"}>{approved ? "Approved" : "Draft"}</Badge>
        {syllabus.source_file_name ? (
          <Badge variant="outline">
            <FileText className="h-3 w-3" aria-hidden="true" />
            {syllabus.source_file_name}
            {syllabus.source_file_size ? ` · ${formatFileSize(syllabus.source_file_size)}` : ""}
            {syllabus.page_count
              ? ` · ${syllabus.page_count} ${syllabus.page_count === 1 ? "page" : "pages"}`
              : ""}
          </Badge>
        ) : (
          <Badge variant="outline">Manual checklist</Badge>
        )}
        {syllabus.extraction_confidence != null ? (
          <Badge variant="outline">
            AI confidence {Math.round(Number(syllabus.extraction_confidence) * 100)}%
          </Badge>
        ) : null}
        {syllabus.analyzed_at ? (
          <Badge variant="outline">
            Analyzed {formatDisplayDate(String(syllabus.analyzed_at).slice(0, 10), "d MMM yyyy")}
          </Badge>
        ) : null}
        {linkedGoal ? (
          <Link href={`/goals/${linkedGoal.id}`} className={GOAL_BADGE_CLASS} title={linkedGoal.title}>
            Goal: {linkedGoal.title}
          </Link>
        ) : null}
      </div>

      {syllabus.analysis_notes?.length > 0 ? (
        <div className="mb-6 rounded-xl border border-warn/30 bg-warn/[0.04] p-4">
          <p className="flex items-center gap-2 text-sm font-medium text-amber-100">
            <AlertTriangle className="h-4 w-4 text-warn" aria-hidden="true" />
            Notes from the AI analysis
          </p>
          <p className="mt-1 text-xs leading-relaxed text-ink-muted">
            Check these items against the PDF. Items the AI was unsure about have a &quot;Check&quot;
            badge in the checklist.
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs leading-relaxed text-ink-muted">
            {syllabus.analysis_notes.map((note, index) => (
              <li key={index}>{note}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {!approved && !hasText ? (
        <div className="mb-6 rounded-xl border border-line bg-panel/50 px-4 py-3 text-xs leading-relaxed text-ink-muted">
          {syllabus.has_file
            ? "This PDF has no extracted text saved. Upload the PDF again to extract its text, or add topics by hand below."
            : "This checklist was created without a PDF. Add subjects, chapters and topics by hand with the checklist below. AI analysis needs an uploaded text-based PDF."}
        </div>
      ) : null}

      {!approved && hasText ? (
        <Card className="mb-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-accent" aria-hidden="true" />
              AI analysis
            </CardTitle>
            <CardDescription>
              {ai.configured
                ? `PrepTrack can send the extracted text (never the PDF file) to ${ai.providerLabel} (${ai.model}) to build the checklist.`
                : "AI analysis is not available until an AI provider is configured."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {ai.configured ? (
              <>
                <p className="text-xs leading-relaxed text-ink-faint">
                  Only the extracted text below is sent. AI usage is billed by your provider and is
                  not free. PrepTrack asks for your consent every time before it sends text.
                </p>
                <label className="flex items-start gap-2.5 text-sm leading-relaxed text-ink">
                  <Checkbox
                    className="mt-0.5"
                    checked={consent}
                    onChange={(event) => setConsent(event.target.checked)}
                    disabled={analyzing}
                  />
                  <span>
                    I agree that PrepTrack may send the extracted text of this PDF to{" "}
                    {ai.providerLabel} for syllabus analysis.
                  </span>
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    onClick={requestAnalyze}
                    loading={analyzing}
                    disabled={!consent || analyzing}
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    {tree.length > 0 ? "Analyze again with AI" : "Analyze with AI"}
                  </Button>
                  {!consent ? (
                    <span className="text-xs text-ink-faint">Tick the consent box first.</span>
                  ) : null}
                </div>
              </>
            ) : (
              <div
                role="note"
                className="rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-3 text-xs leading-relaxed text-amber-100"
              >
                <p className="font-medium">AI provider is not configured</p>
                <p className="mt-1">{ai.message}</p>
                <p className="mt-1">
                  See SETUP.md section 10 for setup steps for OpenAI, Google Gemini and Anthropic
                  Claude. You can still build the checklist by hand below.
                </p>
              </div>
            )}

            <details className="rounded-lg border border-line bg-panel-2/40">
              <summary className="flex cursor-pointer list-none items-center gap-2 px-3.5 py-2.5 text-xs font-medium text-ink-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60">
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                Show extracted text ({textLength.toLocaleString("en-US")} characters)
              </summary>
              <pre className="scrollbar-slim max-h-64 overflow-auto whitespace-pre-wrap break-words border-t border-line px-3.5 py-3 font-sans text-xs leading-relaxed text-ink-muted">
                {textPreview}
                {textLength > textPreview.length ? "\n\n…" : ""}
              </pre>
            </details>
          </CardContent>
        </Card>
      ) : null}

      <SyllabusChecklist
        tree={tree}
        onToggleTopic={handleToggleTopic}
        onToggleChapter={handleToggleChapter}
        onToggleSubject={handleToggleSubject}
        onSelectAll={handleSelectAll}
        onAddSubject={() => setSubjectModal({ subject: null })}
        onEditSubject={(subject) => setSubjectModal({ subject })}
        onDeleteSubject={(subject) =>
          setDeleteTarget({
            type: "subject",
            subjectKey: subject.key,
            name: subject.name,
          })
        }
        onAddChapter={(subjectKey) => setChapterModal({ subjectKey, chapter: null })}
        onEditChapter={(subjectKey, chapter) => setChapterModal({ subjectKey, chapter })}
        onDeleteChapter={(subjectKey, chapter) =>
          setDeleteTarget({
            type: "chapter",
            subjectKey,
            chapterKey: chapter.key,
            name: chapter.name,
          })
        }
        onAddTopic={(subjectKey, chapterKey) =>
          setTopicModal({ subjectKey, chapterKey, topic: null })
        }
        onEditTopic={(subject, chapter, topic) =>
          setTopicModal({ subjectKey: subject.key, chapterKey: chapter.key, topic })
        }
        onDeleteTopic={(subject, chapter, topic) =>
          setDeleteTarget({
            type: "topic",
            subjectKey: subject.key,
            chapterKey: chapter.key,
            topicKey: topic.key,
            name: topic.name,
          })
        }
        onReorderSubject={handleReorderSubject}
        onReorderChapter={handleReorderChapter}
        onReorderTopic={handleReorderTopic}
      />

      <Card className="mt-6">
        <CardHeader>
          <CardTitle>{approved ? "Syllabus details and changes" : "Approve and save syllabus"}</CardTitle>
          <CardDescription>
            {approved
              ? "This syllabus is approved. Saving keeps it approved and updates the goal topics for the selected goal."
              : "The checklist is saved as a draft until you approve it. You can edit everything before you save."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Title" htmlFor="syllabus-title">
              <Input
                id="syllabus-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={150}
                disabled={saving}
              />
            </Field>
            <Field label="Exam name" htmlFor="syllabus-exam" optional>
              <Input
                id="syllabus-exam"
                value={examName}
                onChange={(event) => setExamName(event.target.value)}
                maxLength={150}
                placeholder="For example, GATE 2027"
                disabled={saving}
              />
            </Field>
          </div>

          <Field
            label="Link to a goal"
            htmlFor="syllabus-goal"
            optional
            hint="Selected topics become real topics in this goal. Re-saving updates the selection without deleting goal topics that already have tasks."
          >
            <Select
              id="syllabus-goal"
              value={goalId}
              onChange={(event) => setGoalId(event.target.value)}
              disabled={saving}
            >
              <option value="">No goal — save the checklist only</option>
              {goals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title}
                  {goal.status !== "active" ? ` (${goal.status})` : ""}
                </option>
              ))}
            </Select>
          </Field>

          {staleLinkedGoal ? (
            <p className="rounded-lg border border-warn/30 bg-warn/10 px-3 py-2 text-xs leading-relaxed text-amber-100">
              The goal linked before is no longer available. Pick another goal, or save without a
              goal.
            </p>
          ) : null}

          <div className="rounded-lg border border-line bg-panel-2/40 px-3.5 py-3 text-xs leading-relaxed text-ink-muted">
            <p className="font-medium text-ink">
              {stats.selected} of {stats.total} topics selected ({stats.percentage}%)
            </p>
            <p className="mt-1">
              {goalId
                ? "When you save, the selected topics are added to the chosen goal. Deleting a topic here never deletes a goal topic that already has tasks."
                : "Choose a goal to add the selected topics to it. Without a goal, only the checklist is saved."}{" "}
              Deleting this syllabus later keeps your goals, tasks and completed study history.
            </p>
          </div>

          {stats.selected === 0 && stats.total > 0 ? (
            <p className="text-xs text-bad" role="alert">
              Select at least one topic before you save.
            </p>
          ) : null}
        </CardContent>
        <CardFooter className="justify-between">
          <div className="flex flex-wrap items-center gap-2 text-xs text-ink-faint">
            {approved && linkedGoal ? (
              <Link
                href={`/goals/${linkedGoal.id}`}
                className={buttonClass({ variant: "secondary", size: "sm" })}
              >
                Open goal
              </Link>
            ) : null}
            {approved ? (
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-ok" aria-hidden="true" />
                Approved
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                Your approval is required before these topics are used.
              </span>
            )}
          </div>
          <Button
            onClick={handleSave}
            loading={saving}
            disabled={saving || analyzing || stats.total === 0 || stats.selected === 0}
          >
            {approved ? "Save changes" : "Approve and save syllabus"}
          </Button>
        </CardFooter>
      </Card>

      <SubjectModal
        open={Boolean(subjectModal)}
        onClose={() => setSubjectModal(null)}
        initial={subjectModal?.subject ?? null}
        onSave={handleSaveSubject}
      />
      <ChapterModal
        open={Boolean(chapterModal)}
        onClose={() => setChapterModal(null)}
        initial={chapterModal?.chapter ?? null}
        onSave={handleSaveChapter}
      />
      <TopicModal
        open={Boolean(topicModal)}
        onClose={() => setTopicModal(null)}
        initial={topicModal?.topic ?? null}
        onSave={handleSaveTopic}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmTreeDelete}
        title={deleteTitle}
        description={deleteDescription}
        confirmLabel="Remove"
      />

      <ConfirmDialog
        open={reanalyzeOpen}
        onClose={() => setReanalyzeOpen(false)}
        onConfirm={() => {
          setReanalyzeOpen(false);
          runAnalyze();
        }}
        title="Analyze again with AI?"
        description="This replaces the checklist below with a new AI result. You review it again before approval. Unsaved checklist edits are lost."
        confirmLabel="Analyze again"
        tone="primary"
      />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => (deleting ? null : setDeleteOpen(false))}
        onConfirm={confirmDeleteSyllabus}
        loading={deleting}
        title={`Delete "${syllabus.title}"?`}
        description="This removes the uploaded syllabus, its private PDF file and its checklist. Your goals, tasks and completed study history stay. This cannot be undone."
        confirmLabel="Delete syllabus"
      />
    </div>
  );
}
