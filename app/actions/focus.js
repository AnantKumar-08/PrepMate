"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned, resolveTaskRefs } from "@/lib/server/ownership";
import { fieldErrors } from "@/lib/validation/helpers";
import { focusSessionCreateSchema, focusSessionIdSchema } from "@/lib/validation/focus";

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

function revalidateFocusPaths() {
  revalidatePath("/focus");
  revalidatePath("/dashboard");
}

// ---------------------------------------------------------------------------
// Save a completed focus block
// ---------------------------------------------------------------------------

export async function saveFocusSession(input) {
  const parsed = focusSessionCreateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const resolved = await resolveTaskRefs(supabase, userId, data);
  if (resolved.error) return fail(resolved.error, resolved.errors);

  const { error } = await supabase.from("focus_sessions").insert({
    user_id: userId,
    ...resolved.refs,
    started_at: new Date(data.started_at).toISOString(),
    ended_at: new Date(data.ended_at).toISOString(),
    planned_minutes: data.planned_minutes,
    actual_minutes: data.actual_minutes,
  });
  if (error) {
    console.error("[focus] save failed:", error.code, error.message);
    return fail(
      "Could not save the focus session. Check that the SQL migrations have been run, then try again.",
    );
  }

  revalidateFocusPaths();
  return { ok: true, message: "Focus session saved." };
}

// ---------------------------------------------------------------------------
// Delete
// ---------------------------------------------------------------------------

export async function deleteFocusSession(input) {
  const parsed = focusSessionIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const existingRes = await fetchOwned(supabase, "focus_sessions", parsed.data.id, userId, "id");
  if (existingRes.error) return fail("Could not load the focus session. Try again.");
  if (!existingRes.row) return fail("Focus session not found.");

  const { error } = await supabase
    .from("focus_sessions")
    .delete()
    .eq("id", parsed.data.id)
    .eq("user_id", userId);
  if (error) {
    console.error("[focus] delete failed:", error.code, error.message);
    return fail("Could not delete the focus session. Try again.");
  }

  revalidateFocusPaths();
  return { ok: true, message: "Focus session deleted." };
}
