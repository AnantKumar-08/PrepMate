"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned, resolveTaskRefs } from "@/lib/server/ownership";
import { fieldErrors } from "@/lib/validation/helpers";
import {
  mistakeCreateSchema,
  mistakeIdSchema,
  mistakeResolveSchema,
  mistakeUpdateSchema,
} from "@/lib/validation/mistakes";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

function revalidateMistakePaths() {
  revalidatePath("/mistakes");
  revalidatePath("/revision");
}

// ---------------------------------------------------------------------------
// Create
// ---------------------------------------------------------------------------

export async function createMistake(input) {
  const parsed = mistakeCreateSchema.safeParse(input);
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
    .from("mistake_book")
    .insert({
      user_id: userId,
      ...resolved.refs,
      question: data.question,
      mistake_category: data.mistake_category,
      correct_explanation: data.correct_explanation || null,
      source: data.source || null,
      is_resolved: false,
      resolved_at: null,
    })
    .select("id")
    .single();
  if (error) {
    console.error("[mistakes] create failed:", error.code, error.message);
    return fail(
      "Could not save the mistake. Check that the SQL migrations have been run, then try again.",
    );
  }

  revalidateMistakePaths();
  return { ok: true, mistakeId: row.id, message: "Mistake added." };
}

// ---------------------------------------------------------------------------
// Update
// ---------------------------------------------------------------------------

export async function updateMistake(input) {
  const parsed = mistakeUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const existingRes = await fetchOwned(supabase, "mistake_book", data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the mistake. Try again.");
  if (!existingRes.row) return fail("Mistake not found.");

  const resolved = await resolveTaskRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  const { error } = await supabase
    .from("mistake_book")
    .update({
      ...resolved.refs,
      question: data.question,
      mistake_category: data.mistake_category,
      correct_explanation: data.correct_explanation || null,
      source: data.source || null,
    })
    .eq("id", data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[mistakes] update failed:", error.code, error.message);
    return fail("Could not update the mistake. Try again.");
  }

  revalidateMistakePaths();
  return { ok: true, message: "Mistake updated." };
}

// ---------------------------------------------------------------------------
// Revision status (resolved / open)
// ---------------------------------------------------------------------------

export async function setMistakeResolved(input) {
  const parsed = mistakeResolveSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const { id, resolved } = parsed.data;

  const existingRes = await fetchOwned(supabase, "mistake_book", id, userId, "id");
  if (existingRes.error) return fail("Could not load the mistake. Try again.");
  if (!existingRes.row) return fail("Mistake not found.");

  const { error } = await supabase
    .from("mistake_book")
    .update({
      is_resolved: resolved,
      resolved_at: resolved ? new Date().toISOString() : null,
    })
    .eq("id", id)
    .eq("user_id", userId);
  if (error) {
    console.error("[mistakes] resolve failed:", error.code, error.message);
    return fail("Could not update the mistake. Try again.");
  }

  revalidateMistakePaths();
  return {
    ok: true,
    resolved,
    message: resolved ? "Mistake marked resolved." : "Mistake reopened.",
  };
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export async function deleteMistake(input) {
  const parsed = mistakeIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const existingRes = await fetchOwned(supabase, "mistake_book", parsed.data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the mistake. Try again.");
  if (!existingRes.row) return fail("Mistake not found.");

  const { error } = await supabase
    .from("mistake_book")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[mistakes] delete failed:", error.code, error.message);
    return fail("Could not delete the mistake. Try again.");
  }

  revalidateMistakePaths();
  return { ok: true, message: "Mistake deleted." };
}
