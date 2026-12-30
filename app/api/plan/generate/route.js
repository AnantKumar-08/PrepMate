import { revalidatePath } from "next/cache";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadGoalPlanContext, loadPlanProposal } from "@/lib/data/plans";
import { fetchOwned } from "@/lib/server/ownership";
import {
  deleteOwnedGeneration,
  insertPlanDaysAndItems,
} from "@/lib/server/plans";
import { planGenerateSchema } from "@/lib/validation/plans";
import { getAiSettings } from "@/lib/ai/provider";
import { buildTopicsForAi, generatePlanProposal } from "@/lib/ai/plan-generator";
import {
  computeFeasibility,
  feasibilityForStorage,
} from "@/lib/plans/feasibility";
import { todayString } from "@/lib/goals/duration";

export const runtime = "nodejs";

function json(body, status = 200) {
  return Response.json(body, { status });
}

function statusForCode(code) {
  if (code === "ai_not_configured") return 503;
  if (code === "ai_rate_limited") return 429;
  if (code === "ai_invalid_output" || code === "ai_empty_plan") return 422;
  return 502;
}

/**
 * Generate a study-plan proposal for one goal.
 *
 * Secure server-side route:
 * 1. Checks the session and that the goal, topics and proposal (if any) belong
 *    to the signed-in user.
 * 2. Re-runs the feasibility check on the server BEFORE any AI call. When the
 *    plan does not fit, the route returns the numbers and no AI request is made.
 * 3. Requires the consent flag and checks the server-side AI settings.
 * 4. Sends topic names, dates and study preferences only. The model answer is
 *    validated with Zod and stored as a draft proposal. No study_tasks are
 *    created here; that happens only in approvePlan after explicit approval.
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
    return json({ ok: false, code: "unauthorized", message: "Sign in to generate a study plan." }, 401);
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

  const parsed = planGenerateSchema.safeParse(body);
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
  const data = parsed.data;
  const today = todayString();

  if (data.start_date < today) {
    return json(
      { ok: false, code: "invalid_request", message: "Pick a start date of today or later." },
      400,
    );
  }

  // Goal ownership check (also hides other users' goals behind 404).
  const goalRes = await fetchOwned(supabase, "academic_goals", data.goal_id, userId, "id, title");
  if (goalRes.error) {
    return json({ ok: false, code: "server_error", message: "Could not load the goal. Try again." }, 500);
  }
  if (!goalRes.row) {
    return json({ ok: false, code: "not_found", message: "Goal not found." }, 404);
  }

  const contextRes = await loadGoalPlanContext(supabase, userId, goalRes.row.id);
  if (contextRes.error) {
    return json(
      { ok: false, code: "server_error", message: "Could not load the goal topics. Try again." },
      500,
    );
  }
  if (!contextRes.data) {
    return json({ ok: false, code: "not_found", message: "Goal not found." }, 404);
  }
  const { goal, topics } = contextRes.data;

  const goalTopicIds = new Set(topics.map((topic) => topic.id));
  const includedIds = [...new Set(data.included_topic_ids)];
  if (includedIds.some((id) => !goalTopicIds.has(id))) {
    return json(
      {
        ok: false,
        code: "invalid_request",
        message: "Some selected topics are not in this goal. Reload the page and pick the topics again.",
      },
      400,
    );
  }
  if (includedIds.length === 0) {
    return json(
      { ok: false, code: "no_topics", message: "Include at least one topic in the plan." },
      422,
    );
  }

  // Server-side feasibility check, before the provider is touched.
  const feasibility = computeFeasibility({
    topics,
    includedTopicIds: includedIds,
    startDate: data.start_date,
    targetDate: data.target_deadline,
    dailyHours: data.daily_study_hours,
    studyDays: data.weekly_study_days,
    holidays: data.holidays,
    level: data.preparation_level,
    intensity: data.intensity,
    includeRevision: data.include_revision,
    includeMock: data.include_mock,
    today,
  });

  if (!feasibility.canGenerate) {
    return json(
      {
        ok: false,
        code: feasibility.status === "ready" ? "plan_not_ready" : feasibility.status,
        message:
          feasibility.reasons[0] ||
          "This plan does not fit your time yet. Adjust the settings and try again.",
        reasons: feasibility.reasons,
        feasibility: feasibilityForStorage(feasibility),
      },
      422,
    );
  }

  // Provider settings stay on the server.
  const settings = getAiSettings();
  if (!settings.ok) {
    return json({ ok: false, code: "ai_not_configured", message: settings.message }, 503);
  }

  // Full-plan regeneration: keep the locked days of the old proposal.
  let oldProposal = null;
  let lockedDays = [];
  let lockedDates = [];
  let allowedDates = feasibility.plannedStudyDates;
  let oldLockedDateSet = new Set();

  if (data.replace_generation_id) {
    const oldRes = await loadPlanProposal(supabase, userId, data.replace_generation_id);
    if (oldRes.error) {
      return json(
        { ok: false, code: "server_error", message: "Could not load the old proposal. Try again." },
        500,
      );
    }
    if (!oldRes.data) {
      return json({ ok: false, code: "not_found", message: "Plan proposal not found." }, 404);
    }
    oldProposal = oldRes.data;
    if (oldProposal.generation.goal_id !== goal.id) {
      return json(
        { ok: false, code: "invalid_request", message: "That proposal belongs to a different goal." },
        400,
      );
    }
    if (oldProposal.generation.status !== "proposed") {
      return json(
        { ok: false, code: "not_proposed", message: "Only a draft proposal can be regenerated." },
        409,
      );
    }
    lockedDays = oldProposal.days.filter((day) => day.is_locked);
    lockedDates = lockedDays.map((day) => day.plan_date);
    oldLockedDateSet = new Set(lockedDates);
    allowedDates = feasibility.plannedStudyDates.filter((date) => !oldLockedDateSet.has(date));
    if (allowedDates.length === 0) {
      return json(
        {
          ok: false,
          code: "all_days_locked",
          message: "All planned days are locked. Unlock at least one day before you regenerate the plan.",
        },
        409,
      );
    }
  }

  const includedSet = new Set(includedIds);
  const includedTopics = topics.filter((topic) => includedSet.has(topic.id));
  const topicsForAi = buildTopicsForAi(includedTopics, data.preparation_level);
  const keyByTopicId = new Map(topicsForAi.map((topic) => [topic.id, topic.key]));

  const lockedDaysForAi = lockedDays.map((day) => ({
    date: day.plan_date,
    note: day.note ?? null,
    items: (day.items ?? []).map((item) => ({
      topic_key: item.topic_id ? keyByTopicId.get(item.topic_id) ?? null : null,
      title: item.task_title,
      type: item.task_type,
      minutes: item.estimated_minutes,
    })),
  }));

  const result = await generatePlanProposal({
    goal,
    request: {
      ...data,
      locked_dates: lockedDates,
      locked_days: lockedDaysForAi,
    },
    topicsForAi,
    allowedDates,
    feasibility,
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

  // The proposal may have been approved, discarded or changed while the AI worked.
  if (oldProposal) {
    const stillRes = await fetchOwned(
      supabase,
      "ai_plan_generations",
      oldProposal.generation.id,
      userId,
      "id, status",
    );
    if (stillRes.error) {
      return json(
        { ok: false, code: "server_error", message: "Could not check the old proposal. Try again." },
        500,
      );
    }
    if (!stillRes.row || stillRes.row.status !== "proposed") {
      return json(
        {
          ok: false,
          code: "not_proposed",
          message:
            "The old proposal was approved, discarded or changed while the AI was working. Reload the page and try again.",
        },
        409,
      );
    }
  }

  // Build the final day list: new AI days + the preserved locked days.
  const newDays = result.days
    .filter((day) => !oldLockedDateSet.has(day.date))
    .map((day) => ({
      date: day.date,
      is_locked: false,
      note: day.note ?? null,
      items: day.items,
    }));
  const preservedDays = lockedDays.map((day) => ({
    date: day.plan_date,
    is_locked: true,
    note: day.note ?? null,
    items: (day.items ?? []).map((item, index) => ({
      topic_id: item.topic_id && includedSet.has(item.topic_id) ? item.topic_id : null,
      subject_name: item.subject_name ?? null,
      chapter_name: item.chapter_name ?? null,
      task_title: item.task_title,
      task_type: item.task_type,
      estimated_minutes: item.estimated_minutes,
      priority: item.priority,
      position: index,
    })),
  }));
  const allDays = [...newDays, ...preservedDays].sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : 0,
  );
  const finalItemCount = allDays.reduce((sum, day) => sum + day.items.length, 0);
  const finalTotalMinutes = allDays.reduce(
    (sum, day) => sum + day.items.reduce((daySum, item) => daySum + item.estimated_minutes, 0),
    0,
  );

  const parameters = {
    start_date: data.start_date,
    target_deadline: data.target_deadline || null,
    daily_study_hours: data.daily_study_hours,
    daily_minutes: feasibility.dailyMinutes,
    capacity_minutes: feasibility.capacityMinutes,
    weekly_study_days: [...new Set(data.weekly_study_days)].sort((a, b) => a - b),
    holidays: data.holidays ?? [],
    preparation_level: data.preparation_level,
    intensity: data.intensity,
    include_revision: data.include_revision,
    include_mock: data.include_mock,
    included_topic_ids: includedIds,
    planned_finish_date: feasibility.plannedEndDate,
    ai_notes: result.notes ?? [],
  };

  const { data: generation, error: generationError } = await supabase
    .from("ai_plan_generations")
    .insert({
      user_id: userId,
      goal_id: goal.id,
      status: "proposed",
      provider: result.provider,
      model: result.model,
      parameters,
      feasibility: { ...feasibilityForStorage(feasibility), warnings: result.warnings ?? [] },
      summary: result.summary || `Study plan for ${goal.title}.`,
      total_estimated_minutes: finalTotalMinutes,
    })
    .select("id")
    .single();

  if (generationError || !generation) {
    console.error("[plans] generation insert failed:", generationError?.code, generationError?.message);
    return json(
      {
        ok: false,
        code: "save_failed",
        message: "The plan was written, but the proposal could not be saved. Try again.",
      },
      500,
    );
  }

  const inserted = await insertPlanDaysAndItems(supabase, userId, generation.id, allDays);
  if (!inserted.ok) {
    await deleteOwnedGeneration(supabase, userId, generation.id);
    return json(
      { ok: false, code: "save_failed", message: "Could not save the plan proposal. Try again." },
      500,
    );
  }

  if (oldProposal) {
    await deleteOwnedGeneration(supabase, userId, oldProposal.generation.id);
  }

  for (const path of [
    "/planner",
    "/planner/plan",
    `/planner/plan/${generation.id}`,
    `/goals/${goal.id}`,
    "/goals",
    "/dashboard",
  ]) {
    revalidatePath(path);
  }

  return json({
    ok: true,
    generationId: generation.id,
    summary: result.summary ?? "",
    counts: { days: allDays.length, items: finalItemCount, minutes: finalTotalMinutes },
    warnings: result.warnings ?? [],
    lockedDaysPreserved: lockedDays.length,
  });
}
