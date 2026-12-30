"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned, resolveTaskRefs } from "@/lib/server/ownership";
import { fieldErrors } from "@/lib/validation/helpers";
import {
  bookmarkCreateSchema,
  bookmarkIdSchema,
  bookmarkUpdateSchema,
  noteCreateSchema,
  noteIdSchema,
  notePinSchema,
  noteUpdateSchema,
} from "@/lib/validation/notes";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

function revalidateNotesPaths() {
  revalidatePath("/notes");
}

// ---------------------------------------------------------------------------
// Notes
// ---------------------------------------------------------------------------

export async function createNote(input) {
  const parsed = noteCreateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const resolved = await resolveTaskRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  const { data: row, error } = await supabase
    .from("study_notes")
    .insert({
      user_id: userId,
      ...resolved.refs,
      title: data.title,
      content: data.content,
      tags: data.tags,
      is_pinned: false,
    })
    .select("id")
    .single();
  if (error) {
    console.error("[notes] create note failed:", error.code, error.message);
    return fail(
      "Could not save the note. Check that the SQL migrations have been run, then try again.",
    );
  }

  revalidateNotesPaths();
  return { ok: true, noteId: row.id, message: "Note saved." };
}

export async function updateNote(input) {
  const parsed = noteUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const existingRes = await fetchOwned(supabase, "study_notes", data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the note. Try again.");
  if (!existingRes.row) return fail("Note not found.");

  const resolved = await resolveTaskRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  const { error } = await supabase
    .from("study_notes")
    .update({
      ...resolved.refs,
      title: data.title,
      content: data.content,
      tags: data.tags,
    })
    .eq("id", data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[notes] update note failed:", error.code, error.message);
    return fail("Could not update the note. Try again.");
  }

  revalidateNotesPaths();
  return { ok: true, message: "Note updated." };
}

export async function setNotePinned(input) {
  const parsed = notePinSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { id, pinned } = parsed.data;

  const existingRes = await fetchOwned(supabase, "study_notes", id, userId, "id");
  if (existingRes.error) return fail("Could not load the note. Try again.");
  if (!existingRes.row) return fail("Note not found.");

  const { error } = await supabase
    .from("study_notes")
    .update({ is_pinned: pinned })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) {
    console.error("[notes] pin failed:", error.code, error.message);
    return fail("Could not update the note. Try again.");
  }

  revalidateNotesPaths();
  return { ok: true, pinned, message: pinned ? "Note pinned." : "Note unpinned." };
}

export async function deleteNote(input) {
  const parsed = noteIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const existingRes = await fetchOwned(supabase, "study_notes", parsed.data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the note. Try again.");
  if (!existingRes.row) return fail("Note not found.");

  const { error } = await supabase
    .from("study_notes")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[notes] delete note failed:", error.code, error.message);
    return fail("Could not delete the note. Try again.");
  }

  revalidateNotesPaths();
  return { ok: true, message: "Note deleted." };
}

// ---------------------------------------------------------------------------
// Bookmarks
// ---------------------------------------------------------------------------

export async function createBookmark(input) {
  const parsed = bookmarkCreateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const resolved = await resolveTaskRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  const { data: row, error } = await supabase
    .from("bookmarks")
    .insert({
      user_id: userId,
      ...resolved.refs,
      title: data.title,
      url: data.url,
      description: data.description || null,
      tags: data.tags,
    })
    .select("id")
    .single();
  if (error) {
    console.error("[notes] create bookmark failed:", error.code, error.message);
    return fail(
      "Could not save the bookmark. Check that the SQL migrations have been run, then try again.",
    );
  }

  revalidateNotesPaths();
  return { ok: true, bookmarkId: row.id, message: "Bookmark saved." };
}

export async function updateBookmark(input) {
  const parsed = bookmarkUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const existingRes = await fetchOwned(supabase, "bookmarks", data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the bookmark. Try again.");
  if (!existingRes.row) return fail("Bookmark not found.");

  const resolved = await resolveTaskRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  const { error } = await supabase
    .from("bookmarks")
    .update({
      ...resolved.refs,
      title: data.title,
      url: data.url,
      description: data.description || null,
      tags: data.tags,
    })
    .eq("id", data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[notes] update bookmark failed:", error.code, error.message);
    return fail("Could not update the bookmark. Try again.");
  }

  revalidateNotesPaths();
  return { ok: true, message: "Bookmark updated." };
}

export async function deleteBookmark(input) {
  const parsed = bookmarkIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const existingRes = await fetchOwned(supabase, "bookmarks", parsed.data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the bookmark. Try again.");
  if (!existingRes.row) return fail("Bookmark not found.");

  const { error } = await supabase
    .from("bookmarks")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[notes] delete bookmark failed:", error.code, error.message);
    return fail("Could not delete the bookmark. Try again.");
  }

  revalidateNotesPaths();
  return { ok: true, message: "Bookmark deleted." };
}
