"use client";

import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import {
  Bookmark,
  ExternalLink,
  NotebookPen,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import PageHeader from "@/components/layout/page-header";
import Badge from "@/components/ui/badge";
import Button from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import ConfirmDialog from "@/components/ui/confirm-dialog";
import EmptyState from "@/components/ui/empty-state";
import Input from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import {
  deleteBookmark,
  deleteNote,
  setNotePinned,
} from "@/app/actions/notes";

const NoteFormModal = dynamic(() => import("@/components/notes/note-form-modal"), {
  ssr: false,
  loading: () => (
    <div className="mb-6 animate-pulse rounded-xl border border-line bg-panel/40" aria-hidden="true" />
  ),
});

const BookmarkFormModal = dynamic(() => import("@/components/notes/bookmark-form-modal"), {
  ssr: false,
  loading: () => (
    <div className="mb-6 animate-pulse rounded-xl border border-line bg-panel/40" aria-hidden="true" />
  ),
});

function formatUpdated(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : format(date, "d MMM yyyy");
}

function matchesSearch(search, parts) {
  if (!search) return true;
  const needle = search.toLowerCase();
  return parts.some((part) => String(part || "").toLowerCase().includes(needle));
}

function NotesView({
  notes = [],
  bookmarks = [],
  goals = [],
  subjects = [],
  topics = [],
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [tab, setTab] = useState("notes");
  const [search, setSearch] = useState("");
  const [modal, setModal] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deletePending, setDeletePending] = useState(false);
  const [pinPendingId, setPinPendingId] = useState(null);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const topicMap = useMemo(() => new Map(topics.map((t) => [t.id, t])), [topics]);

  const sortedNotes = useMemo(() => {
    return [...notes].sort((a, b) => {
      if (Boolean(a.is_pinned) !== Boolean(b.is_pinned)) return a.is_pinned ? -1 : 1;
      return String(b.updated_at).localeCompare(String(a.updated_at));
    });
  }, [notes]);

  const sortedBookmarks = useMemo(() => {
    return [...bookmarks].sort((a, b) =>
      String(b.updated_at).localeCompare(String(a.updated_at)),
    );
  }, [bookmarks]);

  const filteredNotes = useMemo(() => {
    return sortedNotes.filter((note) =>
      matchesSearch(search, [note.title, note.content, (note.tags || []).join(" ")]),
    );
  }, [sortedNotes, search]);

  const filteredBookmarks = useMemo(() => {
    return sortedBookmarks.filter((bookmark) =>
      matchesSearch(search, [
        bookmark.title,
        bookmark.url,
        bookmark.description,
        (bookmark.tags || []).join(" "),
      ]),
    );
  }, [sortedBookmarks, search]);

  async function togglePin(note) {
    if (pinPendingId) return;
    setPinPendingId(note.id);
    try {
      const result = await setNotePinned({ id: note.id, pinned: !note.is_pinned });
      if (!result?.ok) {
        toast.error("Could not update note", result?.message || "Try again.");
        return;
      }
      toast.success(result.message || (note.is_pinned ? "Note unpinned." : "Note pinned."));
      router.refresh();
    } catch {
      toast.error("Could not update note", "Try again in a moment.");
    } finally {
      setPinPendingId(null);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || deletePending) return;
    setDeletePending(true);
    try {
      const result =
        deleteTarget.type === "note"
          ? await deleteNote({ id: deleteTarget.id })
          : await deleteBookmark({ id: deleteTarget.id });
      if (!result?.ok) {
        toast.error("Could not delete item", result?.message || "Try again.");
        return;
      }
      toast.success(
        result.message ||
          (deleteTarget.type === "note" ? "Note deleted." : "Bookmark deleted."),
      );
      setDeleteTarget(null);
      router.refresh();
    } catch {
      toast.error("Could not delete item", "Try again in a moment.");
    } finally {
      setDeletePending(false);
    }
  }

  function linkMeta(item) {
    const subject = subjectMap.get(item.subject_id);
    const topic = topicMap.get(item.topic_id);
    return (
      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-faint">
        <span>Updated {formatUpdated(item.updated_at)}</span>
        {subject ? <span>{subject.name}</span> : null}
        {topic ? <span>{topic.name}</span> : null}
      </p>
    );
  }

  function tagList(tags) {
    if (!Array.isArray(tags) || tags.length === 0) return null;
    return (
      <div className="mt-2 flex flex-wrap gap-1.5">
        {tags.map((tag) => (
          <Badge key={tag} variant="outline">
            {tag}
          </Badge>
        ))}
      </div>
    );
  }

  const totalCount = notes.length + bookmarks.length;

  return (
    <div>
      <PageHeader
        eyebrow="Notes & Bookmarks"
        title="Notes & Bookmarks"
        description="Study notes and saved resources linked to your goals, subjects and topics."
        actions={
          tab === "notes" ? (
            <Button onClick={() => setModal({ type: "note", note: null })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New note
            </Button>
          ) : (
            <Button onClick={() => setModal({ type: "bookmark", bookmark: null })}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              New bookmark
            </Button>
          )
        }
      />

      {totalCount === 0 ? (
        <EmptyState
          icon={NotebookPen}
          title="No notes or bookmarks yet"
          description="Write a note or save a link to keep your study material in one place."
        >
          <Button onClick={() => setModal({ type: "note", note: null })}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Write first note
          </Button>
          <Button
            variant="secondary"
            onClick={() => setModal({ type: "bookmark", bookmark: null })}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Save first bookmark
          </Button>
        </EmptyState>
      ) : (
        <>
          <Card className="mb-5">
            <CardContent className="flex flex-wrap items-end gap-3 py-4">
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() => setTab("notes")}
                  aria-pressed={tab === "notes"}
                  className={`rounded-lg border px-3 py-2 text-sm transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                    tab === "notes"
                      ? "border-accent/60 bg-panel/80 text-ink"
                      : "border-line bg-panel/60 text-ink-muted"
                  }`}
                >
                  Notes ({notes.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("bookmarks")}
                  aria-pressed={tab === "bookmarks"}
                  className={`rounded-lg border px-3 py-2 text-sm transition-colors hover:border-accent/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60 ${
                    tab === "bookmarks"
                      ? "border-accent/60 bg-panel/80 text-ink"
                      : "border-line bg-panel/60 text-ink-muted"
                  }`}
                >
                  Bookmarks ({bookmarks.length})
                </button>
              </div>
              <div className="relative min-w-0 flex-1 basis-60">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder={
                    tab === "notes"
                      ? "Search notes and tags"
                      : "Search bookmarks, links and tags"
                  }
                  aria-label={tab === "notes" ? "Search notes" : "Search bookmarks"}
                  className="pl-9"
                />
              </div>
            </CardContent>
          </Card>

          <section aria-label={tab === "notes" ? "Study notes" : "Bookmarks"}>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold tracking-tight text-ink">
                {tab === "notes" ? "Study notes" : "Bookmarks"}
              </h2>
              <span className="text-xs text-ink-faint">
                Showing {tab === "notes" ? filteredNotes.length : filteredBookmarks.length} of{" "}
                {tab === "notes" ? notes.length : bookmarks.length}{" "}
                {tab === "notes" ? (notes.length === 1 ? "note" : "notes") : bookmarks.length === 1 ? "bookmark" : "bookmarks"}
              </span>
            </div>

            {tab === "notes" ? (
              filteredNotes.length === 0 ? (
                <EmptyState
                  icon={NotebookPen}
                  title={
                    notes.length === 0 ? "No notes yet" : "No notes match your search"
                  }
                  description={
                    notes.length === 0
                      ? "Write a note to keep the ideas and formulas you want to remember."
                      : "Try a different word or clear the search."
                  }
                >
                  {notes.length === 0 ? (
                    <Button onClick={() => setModal({ type: "note", note: null })}>
                      <Plus className="h-4 w-4" aria-hidden="true" />
                      New note
                    </Button>
                  ) : search ? (
                    <Button variant="secondary" size="sm" onClick={() => setSearch("")}>
                      Clear search
                    </Button>
                  ) : null}
                </EmptyState>
              ) : (
                <ul className="space-y-3">
                  {filteredNotes.map((note) => (
                    <li key={note.id} className="rounded-xl border border-line bg-panel/60 p-4">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 basis-60">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-sm font-semibold text-ink">
                              {note.title || "Untitled note"}
                            </h3>
                            {note.is_pinned ? <Badge variant="accent">Pinned</Badge> : null}
                          </div>
                          {note.content ? (
                            <p className="mt-1.5 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-ink-muted line-clamp-4">
                              {note.content}
                            </p>
                          ) : null}
                          {tagList(note.tags)}
                          {linkMeta(note)}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label={note.is_pinned ? "Unpin note" : "Pin note"}
                            title={note.is_pinned ? "Unpin note" : "Pin note"}
                            onClick={() => togglePin(note)}
                            loading={pinPendingId === note.id}
                            disabled={Boolean(pinPendingId)}
                          >
                            {note.is_pinned ? (
                              <PinOff className="h-4 w-4" aria-hidden="true" />
                            ) : (
                              <Pin className="h-4 w-4" aria-hidden="true" />
                            )}
                          </Button>
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label="Edit note"
                            title="Edit note"
                            onClick={() => setModal({ type: "note", note })}
                          >
                            <Pencil className="h-4 w-4" aria-hidden="true" />
                          </Button>
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label="Delete note"
                            title="Delete note"
                            onClick={() => setDeleteTarget({ type: "note", id: note.id })}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </Button>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )
            ) : filteredBookmarks.length === 0 ? (
              <EmptyState
                icon={Bookmark}
                title={
                  bookmarks.length === 0
                    ? "No bookmarks yet"
                    : "No bookmarks match your search"
                }
                description={
                  bookmarks.length === 0
                    ? "Save a link to a useful video, page or practice set."
                    : "Try a different word or clear the search."
                }
              >
                {search ? (
                  <Button variant="secondary" size="sm" onClick={() => setSearch("")}>
                    Clear search
                  </Button>
                ) : (
                  <Button
                    onClick={() => setModal({ type: "bookmark", bookmark: null })}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    Save bookmark
                  </Button>
                )}
              </EmptyState>
            ) : (
              <ul className="space-y-3">
                {filteredBookmarks.map((bookmark) => (
                  <li key={bookmark.id} className="rounded-xl border border-line bg-panel/60 p-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1 basis-60">
                        <a
                          href={bookmark.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex max-w-full items-center gap-1.5 text-sm font-semibold text-ink underline-offset-4 hover:text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
                        >
                          <span className="truncate">{bookmark.title || "Untitled bookmark"}</span>
                          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </a>
                        <p className="mt-1 truncate text-xs text-accent/90">{bookmark.url}</p>
                        {bookmark.description ? (
                          <p className="mt-1.5 max-w-2xl whitespace-pre-line text-sm leading-relaxed text-ink-muted">
                            {bookmark.description}
                          </p>
                        ) : null}
                        {tagList(bookmark.tags)}
                        {linkMeta(bookmark)}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="secondary"
                          size="icon"
                          aria-label="Edit bookmark"
                          title="Edit bookmark"
                          onClick={() => setModal({ type: "bookmark", bookmark })}
                        >
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                        </Button>
                        <Button
                          variant="secondary"
                          size="icon"
                          aria-label="Delete bookmark"
                          title="Delete bookmark"
                          onClick={() => setDeleteTarget({ type: "bookmark", id: bookmark.id })}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}

      {modal?.type === "note" ? (
        <NoteFormModal
          open
          onClose={() => setModal(null)}
          note={modal.note}
          goals={goals}
          subjects={subjects}
          topics={topics}
          onSaved={() => router.refresh()}
        />
      ) : null}

      {modal?.type === "bookmark" ? (
        <BookmarkFormModal
          open
          onClose={() => setModal(null)}
          bookmark={modal.bookmark}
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
        title={deleteTarget?.type === "bookmark" ? "Delete this bookmark?" : "Delete this note?"}
        description={
          deleteTarget?.type === "bookmark"
            ? "This removes the saved link from your bookmarks. This cannot be undone."
            : "This removes the note from your records. This cannot be undone."
        }
        confirmLabel={deleteTarget?.type === "bookmark" ? "Delete bookmark" : "Delete note"}
      />
    </div>
  );
}

export default NotesView;
