"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  ListChecks,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import Badge from "@/components/ui/badge";
import Button from "@/components/ui/button";
import Progress from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  checklistStats,
  collectTopicKeys,
  countChapterTopics,
  countSubjectTopics,
  filterChecklist,
} from "@/lib/syllabus/checklist";

const CHECKBOX_CLASS =
  "h-4 w-4 shrink-0 cursor-pointer rounded border border-line-strong bg-panel-2 accent-cyan-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas disabled:cursor-not-allowed disabled:opacity-50";

function TriCheckbox({ checked, indeterminate, onChange, label, disabled }) {
  const ref = useRef(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(indeterminate) && !checked;
  }, [indeterminate, checked]);
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
      aria-label={label}
      className={CHECKBOX_CLASS}
    />
  );
}

function IconButton({ label, onClick, disabled, children, tone = "default" }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={cn(
        "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-faint transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:cursor-not-allowed disabled:opacity-35",
        tone === "danger" ? "hover:bg-bad/10 hover:text-bad" : "hover:bg-panel-2 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Interactive syllabus checklist.
 * Tree state lives in the parent (SyllabusReview). Search, expand/collapse and
 * reorder controls live here.
 */
export default function SyllabusChecklist({
  tree,
  onToggleTopic,
  onToggleChapter,
  onToggleSubject,
  onSelectAll,
  onAddSubject,
  onEditSubject,
  onDeleteSubject,
  onAddChapter,
  onEditChapter,
  onDeleteChapter,
  onAddTopic,
  onEditTopic,
  onDeleteTopic,
  onReorderSubject,
  onReorderChapter,
  onReorderTopic,
}) {
  const [search, setSearch] = useState("");
  const [collapsed, setCollapsed] = useState(() => new Set());

  const searching = search.trim().length > 0;
  const stats = useMemo(() => checklistStats(tree), [tree]);
  const filtered = useMemo(() => filterChecklist(tree, search), [tree, search]);
  const visibleKeys = useMemo(
    () => (searching ? collectTopicKeys(filtered) : null),
    [filtered, searching],
  );

  const visibleTotal = searching ? visibleKeys.size : stats.total;
  let visibleSelected = stats.selected;
  if (searching) {
    visibleSelected = 0;
    for (const subject of tree) {
      for (const chapter of subject.chapters ?? []) {
        for (const topic of chapter.topics ?? []) {
          if (topic.selected && visibleKeys.has(topic.key)) visibleSelected += 1;
        }
      }
    }
  }

  function toggleCollapsed(key) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function expandAll() {
    setCollapsed(new Set());
  }

  function collapseAll() {
    const next = new Set();
    for (const subject of tree) {
      next.add(subject.key);
      for (const chapter of subject.chapters ?? []) next.add(chapter.key);
    }
    setCollapsed(next);
  }

  const isExpanded = (key) => searching || !collapsed.has(key);
  const allChecked = visibleTotal > 0 && visibleSelected === visibleTotal;
  const someChecked = visibleSelected > 0 && visibleSelected < visibleTotal;

  return (
    <section aria-label="Syllabus checklist" className="space-y-4">
      <div className="rounded-xl border border-line bg-panel/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-panel-2 text-accent">
              <ListChecks className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="text-sm font-semibold text-ink">Topic checklist</h2>
              <p className="text-xs text-ink-faint">
                {stats.selected} of {stats.total} topics selected ({stats.percentage}%)
                {stats.uncertain > 0 ? ` · ${stats.uncertain} need a check` : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="sm" onClick={expandAll}>
              Expand all
            </Button>
            <Button variant="secondary" size="sm" onClick={collapseAll}>
              Collapse all
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onSelectAll(true, visibleKeys)}
              disabled={visibleTotal === 0}
            >
              Select all
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onSelectAll(false, visibleKeys)}
              disabled={stats.selected === 0 && visibleSelected === 0}
            >
              Deselect all
            </Button>
            <Button size="sm" onClick={onAddSubject}>
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Add subject
            </Button>
          </div>
        </div>

        <div className="mt-3">
          <Progress value={stats.percentage} label="Selected topics" />
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <div className="relative min-w-[14rem] flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search subjects, chapters, topics or subtopics"
              aria-label="Search topics"
              className="h-9 w-full rounded-lg border border-line bg-panel/80 pl-9 pr-9 text-sm text-ink placeholder:text-ink-faint transition-colors focus:border-accent/60 focus:outline-none focus:ring-2 focus:ring-accent/20"
            />
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-ink-faint hover:bg-panel-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-ink-muted">
            <TriCheckbox
              checked={allChecked}
              indeterminate={someChecked}
              onChange={(checked) => onSelectAll(checked, visibleKeys)}
              label={searching ? "Select matching topics" : "Select all topics"}
              disabled={visibleTotal === 0}
            />
            {searching ? "Select matching topics" : "Select all topics"}
          </label>
        </div>

        {searching ? (
          <p className="mt-2 text-xs text-ink-faint">
            Search is active: showing {visibleTotal} of {stats.total} topics. Select all and Deselect
            all apply only to the matching topics.
          </p>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-panel/40 px-6 py-10 text-center">
          {searching ? (
            <>
              <p className="text-sm font-medium text-ink">
                No topics match &quot;{search.trim()}&quot;
              </p>
              <p className="mt-1 text-sm text-ink-muted">Try a shorter word, or clear the search.</p>
              <Button variant="secondary" size="sm" className="mt-4" onClick={() => setSearch("")}>
                Clear search
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm font-medium text-ink">No topics in the checklist yet</p>
              <p className="mx-auto mt-1 max-w-md text-sm leading-relaxed text-ink-muted">
                Analyze the PDF with AI to fill the checklist, or add a subject and its topics by
                hand.
              </p>
              <Button size="sm" className="mt-4" onClick={onAddSubject}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add subject
              </Button>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((subject) => {
            const fullSubject = tree.find((item) => item.key === subject.key) ?? subject;
            const subjectStats = countSubjectTopics(fullSubject);
            const subjectIndex = tree.findIndex((item) => item.key === subject.key);
            const subjectChecked =
              subjectStats.total > 0 && subjectStats.selected === subjectStats.total;
            const subjectIndeterminate =
              subjectStats.selected > 0 && subjectStats.selected < subjectStats.total;
            const subjectExpanded = isExpanded(subject.key);
            const subjectHasMatch = subject.name.toLowerCase().includes(search.trim().toLowerCase());
            const visibleChapters =
              !searching || subjectHasMatch
                ? subject.chapters ?? []
                : (subject.chapters ?? []).filter(
                    (chapter) =>
                      chapter.topics.length > 0 ||
                      chapter.name.toLowerCase().includes(search.trim().toLowerCase()),
                  );

            return (
              <div
                key={subject.key}
                className="overflow-hidden rounded-xl border border-line bg-panel/45"
              >
                <div className="flex flex-wrap items-center gap-2 px-2.5 py-2.5 sm:px-3">
                  <button
                    type="button"
                    onClick={() => toggleCollapsed(subject.key)}
                    disabled={searching}
                    aria-expanded={subjectExpanded}
                    aria-label={
                      subjectExpanded ? `Collapse ${subject.name}` : `Expand ${subject.name}`
                    }
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-panel-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-40"
                  >
                    {subjectExpanded ? (
                      <ChevronDown className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <ChevronRight className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                  <TriCheckbox
                    checked={subjectChecked}
                    indeterminate={subjectIndeterminate}
                    onChange={(checked) => onToggleSubject(subject.key, checked)}
                    label={`Select all topics in ${subject.name}`}
                    disabled={subjectStats.total === 0}
                  />
                  <div className="min-w-0 flex-1 basis-40">
                    <p className="truncate text-sm font-semibold text-ink" title={subject.name}>
                      {subject.name}
                    </p>
                    <p className="text-[11px] text-ink-faint">
                      {subjectStats.selected} of {subjectStats.total} topics selected
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-0.5">
                    <IconButton
                      label={`Move ${subject.name} up`}
                      onClick={() => onReorderSubject(subjectIndex, -1)}
                      disabled={searching || subjectIndex <= 0}
                    >
                      <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Move ${subject.name} down`}
                      onClick={() => onReorderSubject(subjectIndex, 1)}
                      disabled={searching || subjectIndex < 0 || subjectIndex >= tree.length - 1}
                    >
                      <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconButton>
                    <Button
                      variant="secondary"
                      size="sm"
                      className="ml-1"
                      onClick={() => onAddChapter(subject.key)}
                    >
                      <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                      Chapter
                    </Button>
                    <IconButton
                      label={`Rename ${subject.name}`}
                      onClick={() => onEditSubject(subject)}
                    >
                      <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconButton>
                    <IconButton
                      label={`Delete ${subject.name}`}
                      onClick={() => onDeleteSubject(subject)}
                      tone="danger"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </IconButton>
                  </div>
                </div>

                {subjectExpanded ? (
                  <div className="border-t border-line bg-canvas/30">
                    {visibleChapters.length === 0 ? (
                      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                        <p className="text-xs text-ink-faint">
                          {searching
                            ? "No chapters or topics match the search in this subject."
                            : "No chapters yet. Add a chapter to group topics inside this subject."}
                        </p>
                        {!searching ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onAddChapter(subject.key)}
                          >
                            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                            Add chapter
                          </Button>
                        ) : null}
                      </div>
                    ) : (
                      visibleChapters.map((chapter) => {
                        const fullChapter =
                          fullSubject.chapters.find((item) => item.key === chapter.key) ?? chapter;
                        const chapterStats = countChapterTopics(fullChapter);
                        const chapterIndex = fullSubject.chapters.findIndex(
                          (item) => item.key === chapter.key,
                        );
                        const chapterChecked =
                          chapterStats.total > 0 && chapterStats.selected === chapterStats.total;
                        const chapterIndeterminate =
                          chapterStats.selected > 0 &&
                          chapterStats.selected < chapterStats.total;
                        const chapterExpanded = isExpanded(chapter.key);
                        const chapterHasMatch =
                          subjectHasMatch ||
                          chapter.name.toLowerCase().includes(search.trim().toLowerCase());
                        const visibleTopics =
                          !searching || chapterHasMatch
                            ? chapter.topics ?? []
                            : (chapter.topics ?? []).filter((topic) => visibleKeys.has(topic.key));

                        return (
                          <div key={chapter.key} className="border-b border-line last:border-b-0">
                            <div className="flex flex-wrap items-center gap-2 px-2.5 py-2 pl-4 sm:pl-6">
                              <button
                                type="button"
                                onClick={() => toggleCollapsed(chapter.key)}
                                disabled={searching}
                                aria-expanded={chapterExpanded}
                                aria-label={
                                  chapterExpanded
                                    ? `Collapse ${chapter.name}`
                                    : `Expand ${chapter.name}`
                                }
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-muted hover:bg-panel-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-40"
                              >
                                {chapterExpanded ? (
                                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                ) : (
                                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                                )}
                              </button>
                              <TriCheckbox
                                checked={chapterChecked}
                                indeterminate={chapterIndeterminate}
                                onChange={(checked) =>
                                  onToggleChapter(subject.key, chapter.key, checked)
                                }
                                label={`Select all topics in ${chapter.name}`}
                                disabled={chapterStats.total === 0}
                              />
                              <p
                                className="min-w-0 flex-1 basis-36 truncate text-[13px] font-medium text-ink"
                                title={chapter.name}
                              >
                                {chapter.name}
                              </p>
                              <span className="text-[11px] text-ink-faint">
                                {chapterStats.selected}/{chapterStats.total}
                              </span>
                              <div className="flex items-center gap-0.5">
                                <IconButton
                                  label={`Move ${chapter.name} up`}
                                  onClick={() =>
                                    onReorderChapter(subject.key, chapterIndex, -1)
                                  }
                                  disabled={searching || chapterIndex <= 0}
                                >
                                  <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                </IconButton>
                                <IconButton
                                  label={`Move ${chapter.name} down`}
                                  onClick={() => onReorderChapter(subject.key, chapterIndex, 1)}
                                  disabled={
                                    searching ||
                                    chapterIndex < 0 ||
                                    chapterIndex >= fullSubject.chapters.length - 1
                                  }
                                >
                                  <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                </IconButton>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="ml-1 h-7 px-2 text-[11px]"
                                  onClick={() => onAddTopic(subject.key, chapter.key)}
                                >
                                  <Plus className="h-3 w-3" aria-hidden="true" />
                                  Topic
                                </Button>
                                <IconButton
                                  label={`Rename ${chapter.name}`}
                                  onClick={() => onEditChapter(subject.key, chapter)}
                                >
                                  <Pencil className="h-3 w-3" aria-hidden="true" />
                                </IconButton>
                                <IconButton
                                  label={`Delete ${chapter.name}`}
                                  onClick={() => onDeleteChapter(subject.key, chapter)}
                                  tone="danger"
                                >
                                  <Trash2 className="h-3 w-3" aria-hidden="true" />
                                </IconButton>
                              </div>
                            </div>

                            {chapterExpanded ? (
                              <div className="pb-2 pl-8 pr-3 sm:pl-12">
                                {visibleTopics.length === 0 ? (
                                  <p className="rounded-lg px-2 py-2 text-xs text-ink-faint">
                                    {searching
                                      ? "No topics in this chapter match the search."
                                      : "No topics in this chapter yet."}
                                  </p>
                                ) : (
                                  <ul className="divide-y divide-line/70">
                                    {visibleTopics.map((topic) => {
                                      const topicIndex = fullChapter.topics.findIndex(
                                        (item) => item.key === topic.key,
                                      );
                                      return (
                                        <li
                                          key={topic.key}
                                          className="flex flex-wrap items-start gap-2 py-2"
                                        >
                                          <input
                                            type="checkbox"
                                            checked={Boolean(topic.selected)}
                                            onChange={(event) =>
                                              onToggleTopic(
                                                subject.key,
                                                chapter.key,
                                                topic.key,
                                                event.target.checked,
                                              )
                                            }
                                            aria-label={`Select topic ${topic.name}`}
                                            className={cn(CHECKBOX_CLASS, "mt-0.5")}
                                          />
                                          <div className="min-w-0 flex-1 basis-44">
                                            <p
                                              className={cn(
                                                "break-words text-[13px] leading-snug",
                                                topic.selected
                                                  ? "text-ink"
                                                  : "text-ink-faint line-through decoration-line-strong",
                                              )}
                                            >
                                              {topic.name}
                                            </p>
                                            {topic.subtopics?.length > 0 ? (
                                              <p className="mt-1 break-words text-[11px] leading-relaxed text-ink-faint">
                                                {topic.subtopics.join(" · ")}
                                              </p>
                                            ) : null}
                                            {topic.weightage ||
                                            topic.importance != null ||
                                            topic.difficulty != null ? (
                                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                                {topic.weightage ? (
                                                  <Badge variant="outline">
                                                    {topic.weightage}
                                                  </Badge>
                                                ) : null}
                                                {topic.importance != null ? (
                                                  <Badge variant="outline">
                                                    Importance {topic.importance}
                                                  </Badge>
                                                ) : null}
                                                {topic.difficulty != null ? (
                                                  <Badge variant="outline">
                                                    Difficulty {topic.difficulty}
                                                  </Badge>
                                                ) : null}
                                              </div>
                                            ) : null}
                                          </div>
                                          {topic.uncertain ? (
                                            <Badge
                                              variant="warning"
                                              title="The AI was not sure about this item. Check it against the PDF."
                                            >
                                              <AlertTriangle
                                                className="h-3 w-3"
                                                aria-hidden="true"
                                              />
                                              Check
                                            </Badge>
                                          ) : null}
                                          <div className="flex items-center gap-0.5">
                                            <IconButton
                                              label={`Move ${topic.name} up`}
                                              onClick={() =>
                                                onReorderTopic(
                                                  subject.key,
                                                  chapter.key,
                                                  topicIndex,
                                                  -1,
                                                )
                                              }
                                              disabled={searching || topicIndex <= 0}
                                            >
                                              <ArrowUp className="h-3 w-3" aria-hidden="true" />
                                            </IconButton>
                                            <IconButton
                                              label={`Move ${topic.name} down`}
                                              onClick={() =>
                                                onReorderTopic(
                                                  subject.key,
                                                  chapter.key,
                                                  topicIndex,
                                                  1,
                                                )
                                              }
                                              disabled={
                                                searching ||
                                                topicIndex < 0 ||
                                                topicIndex >= fullChapter.topics.length - 1
                                              }
                                            >
                                              <ArrowDown className="h-3 w-3" aria-hidden="true" />
                                            </IconButton>
                                            <IconButton
                                              label={`Edit ${topic.name}`}
                                              onClick={() =>
                                                onEditTopic(subject, chapter, topic)
                                              }
                                            >
                                              <Pencil className="h-3 w-3" aria-hidden="true" />
                                            </IconButton>
                                            <IconButton
                                              label={`Delete ${topic.name}`}
                                              onClick={() =>
                                                onDeleteTopic(subject, chapter, topic)
                                              }
                                              tone="danger"
                                            >
                                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                                            </IconButton>
                                          </div>
                                        </li>
                                      );
                                    })}
                                  </ul>
                                )}
                              </div>
                            ) : null}
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
