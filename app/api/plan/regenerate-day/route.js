import { revalidatePath } from "next/cache";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadGoalPlanContext } from "@/lib/data/plans";
import { fetchOwned } from "@/lib/server/ownership";
import { refreshGenerationTotal } from "@/lib/server/plans";
import { regenerateDaySchema } from "@/lib/validation/plans";
import { getAiSettings } from "@/lib/ai/provider";
import { buildTopicsForAi, regeneratePlanDay } from "@/lib/ai/plan-generator";
import { getIntensity } from "@/lib/plans/feasibility";

export const runtime = "nodejs";

const PLAN_ITEM_COLUMNS =
  "id, plan_day_id, topic_id, subject_name, chapter_name, task_title, task_type, estimated_minutes, priority, position";

function json(body, status = 200) {
  return Response.json(body, { status });
}

function statusForCode(code) {
  if (code === "ai_not_configured") return 503;
  if (code === "ai_rate_limited") return 429;
  if (code === "ai_invalid_output" || code === "ai_empty_plan") return 422;
  return 502;
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * Ask the AI for fresh items for ONE unlocked day of a draft proposal.
 *
 * Old items are replaced only after the new day is validated and inserted.
 * Locked days are rejected. Approved proposals are read-only. Nothing is
 * written to study_tasks; the proposal stays a draft until it is approved.
 */
export async function POST(request) {
  const supabase = await createClient();
  if (!supabase) {
    return json(
      {
        ok: false,
        code: "not_configured",
        message: "Supabase is not configured. Add your keys to .env.local and restart the server.",
      },
      500,
    );
  }
  const claims = await getClaims(supabase);
  const userId = claims?.sub;
  if (!userId) {
    return json({ ok: false, code: "unauthorized", message: "Sign in to edit this study plan." }, 401);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return json(
      { ok: false, code: "bad_request", message: "The request could not be read. Try again." },
      400,
    );
  }

  const parsed = regenerateDaySchema.safeParse(body);
  if (!parsed.success) {
    return json(
      {
        ok: false,
        code: "invalid_request",
        message: parsed.error.issues[0]?.message || "Check the request and try again.",
      },
      400,
    );
  }
  const { generation_id, day_id } = parsed.data;

  const generationRes = await fetchOwned(
    supabase,
    "ai_plan_generations",
    generation_id,
    userId,
    "id, status, goal_id, parameters, feasibility",
  );
  if (generationRes.error) {
    return json(
      { ok: false, code: "server_error", message: "Could not load the plan proposal. Try again." },
      500,
    );
  }
  const generation = generationRes.row;
  if (!generation) {
    return json({ ok: false, code: "not_found", message: "Plan proposal not found." }, 404);
  }
  if (generation.status !== "proposed") {
    return json(
      {
        ok: false,
        code: "not_proposed",
        message: "Only a draft proposal can be regenerated. This plan is already approved.",
      },
      409,
    );
  }

  const dayRes = await fetchOwned(
    supabase,
    "study_plan_days",
    day_id,
    userId,
    "id, plan_date, is_locked, note, generation_id",
  );
  if (dayRes.error) {
    return json(
      { ok: false, code: "server_error", message: "Could not load this day. Try again." },
      500,
    );
  }
  const day = dayRes.row;
  if (!day || day.generation_id !== generation.id) {
    return json({ ok: false, code: "not_found", message: "Plan day not found." }, 404);
  }
  if (day.is_locked) {
    return json(
      {
        ok: false,
        code: "day_locked",
        message: "This day is locked. Unlock it before you regenerate it.",
      },
      409,
    );
  }

  const contextRes = await loadGoalPlanContext(supabase, userId, generation.goal_id);
  if (contextRes.error) {
    return json(
      { ok: false, code: "server_error", message: "Could not load the goal topics. Try again." },
      500,
    );
  }
  if (!contextRes.data) {
    return json({ ok: false, code: "not_found", message: "The goal for this plan was not found." }, 404);
  }
  const { goal, topics } = contextRes.data;
  const parameters = generation.parameters ?? {};
  const goalTopicIds = new Set(topics.map((topic) => topic.id));
  const includedIds = Array.isArray(parameters.included_topic_ids)
    ? parameters.included_topic_ids.filter((id) => goalTopicIds.has(id))
    : [];
  if (includedIds.length === 0) {
    return json(
      {
        ok: false,
        code: "no_topics",
        message: "This proposal has no included topics. Discard it and generate a new plan.",
      },
      422,
    );
  }
  const includedSet = new Set(includedIds);
  const includedTopics = topics.filter((topic) => includedSet.has(topic.id));
  const level = parameters.preparation_level ?? "beginner";
  const topicsForAi = buildTopicsForAi(includedTopics, level);

  const settings = getAiSettings();
  if (!settings.ok) {
    return json({ ok: false, code: "ai_not_configured", message: settings.message }, 503);
  }

  // Count sessions on the other days so the AI can balance the plan.
  const otherDaysRes = await supabase
    .from("study_plan_days")
    .select("id")
    .eq("user_id", userId)
    .eq("generation_id", generation.id)
    .neq("id", day.id);
  if (otherDaysRes.error) {
    return json(
      { ok: false, code: "server_error", message: "Could not load the other plan days. Try again." },
      500,
    );
  }
  const otherDayIds = (otherDaysRes.data ?? []).map((row) => row.id);
  const sessionsElsewhere = Object.fromEntries(
    topicsForAi.map((topic) => [topic.key, { learn_practice: 0, revise: 0 }]),
  );
  const keyByTopicId = new Map(topicsForAi.map((topic) => [topic.id, topic.key]));
  for (const part of chunk(otherDayIds, 50)) {
    const { data: otherItems, error: otherError } = await supabase
      .from("study_plan_items")
      .select("topic_id, task_type")
      .eq("user_id", userId)
      .in("plan_day_id", part);
    if (otherError) {
      return json(
        { ok: false, code: "server_error", message: "Could not load the other plan items. Try again." },
        500,
      );
    }
    for (const item of otherItems ?? []) {
      if (!item.topic_id) continue;
      const key = keyByTopicId.get(item.topic_id);
      if (!key) continue;
      if (item.task_type === "learn" || item.task_type === "practice") {
        sessionsElsewhere[key].learn_practice += 1;
      } else if (item.task_type === "revise") {
        sessionsElsewhere[key].revise += 1;
      }
    }
  }

  const capacityMinutes =
    Number(parameters.capacity_minutes) ||
    Math.max(
      15,
      Math.round(
        (Number(parameters.daily_study_hours) || 2) *
          60 *
          getIntensity(parameters.intensity ?? "balanced").capacityFactor,
      ),
    );

  const result = await regeneratePlanDay({
    goal,
    parameters,
    topicsForAi,
    date: day.plan_date,
    capacityMinutes,
    sessionsElsewhere,
  });
  if (!result.ok) {
    return json(
      {
        ok: false,
        code: result.code || "ai_error",
        message: result.message || "AI plan generation failed. Try again.",
      },
      statusForCode(result.code),
    );
  }

  // The plan or the day may have changed while the AI worked.
  const stillGen = await fetchOwned(
    supabase,
    "ai_plan_generations",
    generation.id,
    userId,
    "id, status",
  );
  if (stillGen.error) {
    return json(
      { ok: false, code: "server_error", message: "Could not check the plan proposal. Try again." },
      500,
    );
  }
  if (!stillGen.row || stillGen.row.status !== "proposed") {
    return json(
      {
        ok: false,
        code: "not_proposed",
        message: "This plan was approved or removed while the AI was working. Reload the page.",
      },
      409,
    );
  }
  const stillDay = await fetchOwned(supabase, "study_plan_days", day.id, userId, "id, is_locked");
  if (stillDay.error) {
    return json(
      { ok: false, code: "server_error", message: "Could not check this day. Try again." },
      500,
    );
  }
  if (!stillDay.row) {
    return json({ ok: false, code: "not_found", message: "Plan day not found." }, 404);
  }
  if (stillDay.row.is_locked) {
    return json(
      {
        ok: false,
        code: "day_locked",
        message: "This day was locked while the AI was working. Unlock it and try again.",
      },
      409,
    );
  }

  // Read the old item ids first so they can be removed after the new rows exist.
  const oldItemsRes = await supabase
    .from("study_plan_items")
    .select("id")
    .eq("user_id", userId)
    .eq("plan_day_id", day.id);
  if (oldItemsRes.error) {
    return json(
      { ok: false, code: "server_error", message: "Could not load this day's items. Try again." },
      500,
    );
  }
  const oldItemIds = (oldItemsRes.data ?? []).map((item) => item.id);

  const newRows = result.day.items.map((item, index) => ({
    user_id: userId,
    plan_day_id: day.id,
    topic_id: item.topic_id ?? null,
    subject_name: item.subject_name ?? null,
    chapter_name: item.chapter_name ?? null,
    task_title: item.task_title,
    task_type: item.task_type,
    estimated_minutes: item.estimated_minutes,
    priority: item.priority,
    position: index,
  }));

  const insertedRes = await supabase
    .from("study_plan_items")
    .insert(newRows)
    .select(PLAN_ITEM_COLUMNS);
  if (insertedRes.error || !insertedRes.data) {
    console.error("[plans] day items insert failed:", insertedRes.error?.code, insertedRes.error?.message);
    return json(
      {
        ok: false,
        code: "save_failed",
        message: "Could not save the new day. The old items were kept. Try again.",
      },
      500,
    );
  }
  const newItems = [...insertedRes.data].sort((a, b) => (a.position ?? 0) - (b.position ?? 0));

  // Remove the old items now that the new rows exist.
  let deleteError = null;
  for (const part of chunk(oldItemIds, 100)) {
    const { error } = await supabase
      .from("study_plan_items")
      .delete()
      .eq("user_id", userId)
      .eq("plan_day_id", day.id)
      .in("id", part);
    if (error) {
      deleteError = error;
      break;
    }
  }
  if (deleteError) {
    console.error("[plans] old day items delete failed:", deleteError.code, deleteError.message);
    // Roll back the new rows so the day is not doubled.
    for (const part of chunk(newItems.map((item) => item.id), 100)) {
      await supabase
        .from("study_plan_items")
        .delete()
        .eq("user_id", userId)
        .eq("plan_day_id", day.id)
        .in("id", part);
    }
    return json(
      {
        ok: false,
        code: "save_failed",
        message: "Could not replace this day's items. Nothing was changed. Try again.",
      },
      500,
    );
  }

  const { error: noteError } = await supabase
    .from("study_plan_days")
    .update({ note: result.day.note ?? null })
    .eq("id", day.id)
    .eq("user_id", userId)
    .eq("generation_id", generation.id);
  if (noteError) {
    console.error("[plans] day note update failed:", noteError.code, noteError.message);
  }

  await refreshGenerationTotal(supabase, userId, generation.id);
  revalidatePath(`/planner/plan/${generation.id}`);
  revalidatePath(`/goals/${generation.goal_id}`);

  return json({
    ok: true,
    day: {
      id: day.id,
      plan_date: day.plan_date,
      is_locked: false,
      note: result.day.note ?? null,
      items: newItems,
    },
    warnings: result.warnings ?? [],
    overloaded: Boolean(result.overloaded),
  });
}
