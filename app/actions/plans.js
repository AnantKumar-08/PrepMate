"use server";

import { revalidatePath } from "next/cache";
import { getActionContext } from "@/lib/server/action-context";
import { fetchOwned } from "@/lib/server/ownership";
import { loadGoalPlanContext } from "@/lib/data/plans";
import { loadSyllabusTree } from "@/lib/data/syllabus";
import { syncGoalFromSyllabus } from "@/lib/server/syllabus";
import { refreshGenerationTotal, saveApprovedPlan } from "@/lib/server/plans";
import { fieldErrors } from "@/lib/validation/helpers";
import {
  aiGoalSchema,
  planApproveSchema,
  planDayLockSchema,
  planExcludeTopicSchema,
  planGenerationIdSchema,
  planItemCreateSchema,
  planItemIdSchema,
  planItemUpdateSchema,
  planStoredItemSchema,
} from "@/lib/validation/plans";
import { parseDateOnly } from "@/lib/goals/duration";

const PLAN_ITEM_COLUMNS =
  "id, plan_day_id, topic_id, subject_name, chapter_name, task_title, task_type, estimated_minutes, priority, position";
const BASE_PLAN_PATHS = ["/planner", "/planner/plan", "/goals", "/subjects", "/dashboard"];
const NOT_FOUND = Symbol("notFound");

function fail(message, errors) {
  return errors ? { ok: false, message, errors } : { ok: false, message };
}

function revalidatePlanPaths(generationId, goalId) {
  const paths = [...BASE_PLAN_PATHS];
  if (generationId) paths.push(`/planner/plan/${generationId}`);
  if (goalId) paths.push(`/goals/${goalId}`);
  for (const path of paths) revalidatePath(path);
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Load a plan generation the user owns and that is still a draft proposal. */
async function loadProposedGeneration(supabase, userId, generationId) {
  const res = await fetchOwned(
    supabase,
    "ai_plan_generations",
    generationId,
    userId,
    "id, status, goal_id, parameters",
  );
  if (res.error) return { error: "Could not load the plan proposal. Try again." };
  if (!res.row) return { error: "Plan proposal not found." };
  if (res.row.status !== "proposed") {
    return {
      error: "This plan is already approved. Its items can now be edited in the planner.",
    };
  }
  return { generation: res.row };
}

/** Load one plan day that the user owns. */
async function loadDay(supabase, userId, dayId) {
  const res = await fetchOwned(supabase, "study_plan_days", dayId, userId, "id, generation_id, is_locked");
  if (res.error) return { error: "Could not load the plan day. Try again." };
  if (!res.row) return { error: "Plan day not found.", notFound: true };
  return { day: res.row };
}

/** Load a plan item and its day, and reject locked days. */
async function loadEditableItem(supabase, userId, itemId) {
  const itemRes = await fetchOwned(supabase, "study_plan_items", itemId, userId, "id, plan_day_id");
  if (itemRes.error) return { error: "Could not load the plan item. Try again." };
  if (!itemRes.row) return { error: "Plan item not found." };
  const dayRes = await loadDay(supabase, userId, itemRes.row.plan_day_id);
  if (dayRes.error) return { error: dayRes.notFound ? "Plan item not found." : dayRes.error };
  if (dayRes.day.is_locked) {
    return { error: "This day is locked. Unlock it before you change its items." };
  }
  return { itemId: itemRes.row.id, day: dayRes.day };
}

/** Verify that a topic belongs to the goal and is included in the plan. */
async function resolveItemTopic(supabase, userId, goalId, includedIds, topicId) {
  if (!topicId) return { topic: null };
  if (Array.isArray(includedIds) && !includedIds.includes(topicId)) {
    return {
      error: "This topic is left out of this plan.",
      errors: { topic_id: "This topic is left out of this plan." },
    };
  }
  const topicRes = await fetchOwned(
    supabase,
    "topics",
    topicId,
    userId,
    "id, goal_id, subject_id, chapter_name",
  );
  if (topicRes.error) return { error: "Could not load the selected topic. Try again." };
  if (!topicRes.row || topicRes.row.goal_id !== goalId) {
    return {
      error: "Pick a topic from this goal.",
      errors: { topic_id: "Pick a topic from this goal." },
    };
  }
  let subjectName = null;
  if (topicRes.row.subject_id) {
    const subjectRes = await fetchOwned(
      supabase,
      "subjects",
      topicRes.row.subject_id,
      userId,
      "id, goal_id, name",
    );
    if (subjectRes.error) return { error: "Could not load the topic's subject. Try again." };
    if (subjectRes.row && subjectRes.row.goal_id === goalId) subjectName = subjectRes.row.name;
  }
  return {
    topic: {
      id: topicRes.row.id,
      subject_name: subjectName,
      chapter_name: topicRes.row.chapter_name ?? null,
    },
  };
}

function topicFields(topic) {
  return {
    topic_id: topic?.id ?? null,
    subject_name: topic?.subject_name ?? null,
    chapter_name: topic?.chapter_name ?? null,
  };
}

async function nextPosition(supabase, userId, dayId) {
  const res = await supabase
    .from("study_plan_items")
    .select("position")
    .eq("user_id", userId)
    .eq("plan_day_id", dayId)
    .order("position", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (res.error) {
    console.error("[plans] position lookup failed:", res.error.code, res.error.message);
  }
  return (res.data?.position ?? -1) + 1;
}

// ---------------------------------------------------------------------------
// AI-assisted goal creation (Mode 2)
// ---------------------------------------------------------------------------

/**
 * Create a goal from an approved syllabus and copy its selected topics into
 * the goal. The study plan itself is still a separate proposal step; nothing
 * is added to the planner here.
 */
export async function createGoalFromSyllabus(input) {
  const parsed = aiGoalSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const syllabusRes = await fetchOwned(
    supabase,
    "syllabuses",
    data.syllabus_id,
    userId,
    "id, title, exam_name, status",
  );
  if (syllabusRes.error) return fail("Could not load the selected syllabus. Try again.");
  if (!syllabusRes.row) {
    return fail("Pick one of your approved syllabuses.", {
      syllabus_id: "Pick one of your approved syllabuses.",
    });
  }
  const syllabus = syllabusRes.row;
  if (syllabus.status !== "approved") {
    return fail("Only an approved syllabus can be used for a new goal.", {
      syllabus_id: "Approve this syllabus first.",
    });
  }

  const treeRes = await loadSyllabusTree(supabase, userId, syllabus.id);
  if (treeRes.error || !treeRes.data) {
    return fail("Could not load the syllabus topics. Try again.");
  }
  const topics = [];
  for (const subject of treeRes.data) {
    for (const chapter of subject.chapters ?? []) {
      for (const topic of chapter.topics ?? []) {
        if (!topic.is_selected) continue;
        topics.push({
          id: topic.id,
          subjectName: subject.name,
          chapterName: chapter.name,
          name: topic.name,
          subtopics: topic.subtopics,
          weightage: topic.weightage,
          importance: topic.importance,
          difficulty: topic.difficulty,
          uncertain: topic.is_uncertain,
          selected: true,
        });
      }
    }
  }
  if (topics.length === 0) {
    return fail(
      "This syllabus has no selected topics. Open the syllabus, select topics and approve it again.",
      { syllabus_id: "This syllabus has no selected topics." },
    );
  }

  const { data: goalRow, error: goalError } = await supabase
    .from("academic_goals")
    .insert({
      user_id: userId,
      title: data.title,
      exam_name: data.exam_name || syllabus.exam_name || null,
      description: null,
      start_date: data.start_date,
      deadline: data.deadline,
      priority: data.priority,
      preparation_level: data.preparation_level || null,
      target_completion_percentage: 100,
      status: "active",
    })
    .select("id")
    .single();
  if (goalError || !goalRow) {
    console.error("[plans] goal create failed:", goalError?.code, goalError?.message);
    return fail(
      "Could not save the goal. Check that the SQL migrations have been run, then try again.",
    );
  }

  const linked = await syncGoalFromSyllabus(supabase, userId, {
    goalId: goalRow.id,
    syllabusId: syllabus.id,
    topics,
  });
  if (!linked.ok) {
    await supabase.from("academic_goals").delete().eq("id", goalRow.id).eq("user_id", userId);
    return fail(linked.message || "Could not add the syllabus topics to the goal. Try again.");
  }

  for (const path of ["/goals", "/planner", "/planner/plan", "/syllabus", "/subjects", "/dashboard"]) {
    revalidatePath(path);
  }
  revalidatePath(`/goals/${goalRow.id}`);

  return {
    ok: true,
    goalId: goalRow.id,
    topicCount: topics.length,
    message: `Goal created with ${topics.length} ${topics.length === 1 ? "topic" : "topics"} from "${syllabus.title}". Next, build the study plan.`,
  };
}

// ---------------------------------------------------------------------------
// Proposal editing (draft proposals only)
// ---------------------------------------------------------------------------

export async function updatePlanItem(input) {
  const parsed = planItemUpdateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const found = await loadEditableItem(supabase, userId, data.id);
  if (found.error) return fail(found.error);

  const genState = await loadProposedGeneration(supabase, userId, found.day.generation_id);
  if (genState.error) return fail(genState.error);
  const generation = genState.generation;

  const targetRes = await loadDay(supabase, userId, data.day_id);
  if (targetRes.error) {
    return fail(
      targetRes.notFound ? "Pick a day from this proposal." : targetRes.error,
      targetRes.notFound ? { day_id: "Pick a day from this proposal." } : undefined,
    );
  }
  const targetDay = targetRes.day;
  if (targetDay.generation_id !== generation.id) {
    return fail("Pick a day from this proposal.", { day_id: "Pick a day from this proposal." });
  }
  if (targetDay.is_locked) {
    return fail("That day is locked. Pick an unlocked day.", { day_id: "That day is locked." });
  }

  const topicRes = await resolveItemTopic(
    supabase,
    userId,
    generation.goal_id,
    generation.parameters?.included_topic_ids,
    data.topic_id,
  );
  if (topicRes.error) return fail(topicRes.error, topicRes.errors);

  const moved = targetDay.id !== found.day.id;
  const patch = {
    task_title: data.title,
    task_type: data.task_type,
    estimated_minutes: data.estimated_minutes,
    priority: data.priority,
    ...topicFields(topicRes.topic),
  };
  if (moved) {
    patch.plan_day_id = targetDay.id;
    patch.position = await nextPosition(supabase, userId, targetDay.id);
  }

  const { data: updated, error } = await supabase
    .from("study_plan_items")
    .update(patch)
    .eq("id", found.itemId)
    .eq("user_id", userId)
    .select(PLAN_ITEM_COLUMNS)
    .maybeSingle();
  if (error) {
    console.error("[plans] item update failed:", error.code, error.message);
    return fail("Could not update the plan item. Try again.");
  }
  if (!updated) return fail("Plan item not found. Reload the page.");

  await refreshGenerationTotal(supabase, userId, generation.id);
  revalidatePlanPaths(generation.id, generation.goal_id);
  return { ok: true, item: updated, message: moved ? "Item moved to another day." : "Item updated." };
}

export async function addPlanItem(input) {
  const parsed = planItemCreateSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const genState = await loadProposedGeneration(supabase, userId, data.generation_id);
  if (genState.error) return fail(genState.error);
  const generation = genState.generation;

  const dayRes = await loadDay(supabase, userId, data.day_id);
  if (dayRes.error) {
    return fail(
      dayRes.notFound ? "Pick a day from this proposal." : dayRes.error,
      dayRes.notFound ? { day_id: "Pick a day from this proposal." } : undefined,
    );
  }
  const day = dayRes.day;
  if (day.generation_id !== generation.id) {
    return fail("Pick a day from this proposal.", { day_id: "Pick a day from this proposal." });
  }
  if (day.is_locked) {
    return fail("This day is locked. Unlock it before you add items.");
  }

  const topicRes = await resolveItemTopic(
    supabase,
    userId,
    generation.goal_id,
    generation.parameters?.included_topic_ids,
    data.topic_id,
  );
  if (topicRes.error) return fail(topicRes.error, topicRes.errors);

  const { data: inserted, error } = await supabase
    .from("study_plan_items")
    .insert({
      user_id: userId,
      plan_day_id: day.id,
      ...topicFields(topicRes.topic),
      task_title: data.title,
      task_type: data.task_type,
      estimated_minutes: data.estimated_minutes,
      priority: data.priority,
      position: await nextPosition(supabase, userId, day.id),
    })
    .select(PLAN_ITEM_COLUMNS)
    .single();
  if (error || !inserted) {
    console.error("[plans] item add failed:", error?.code, error?.message);
    return fail("Could not add the item. Try again.");
  }

  await refreshGenerationTotal(supabase, userId, generation.id);
  revalidatePlanPaths(generation.id, generation.goal_id);
  return { ok: true, item: inserted, message: "Item added." };
}

export async function deletePlanItem(input) {
  const parsed = planItemIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const found = await loadEditableItem(supabase, userId, parsed.data.id);
  if (found.error) return fail(found.error);

  const genState = await loadProposedGeneration(supabase, userId, found.day.generation_id);
  if (genState.error) return fail(genState.error);
  const generation = genState.generation;

  const { data: deleted, error } = await supabase
    .from("study_plan_items")
    .delete()
    .eq("id", found.itemId)
    .eq("user_id", userId)
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[plans] item delete failed:", error.code, error.message);
    return fail("Could not remove the item. Try again.");
  }
  if (!deleted) return fail("Plan item not found. Reload the page.");

  await refreshGenerationTotal(supabase, userId, generation.id);
  revalidatePlanPaths(generation.id, generation.goal_id);
  return { ok: true, id: found.itemId, message: "Item removed." };
}

export async function setPlanDayLock(input) {
  const parsed = planDayLockSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;
  const genState = await loadProposedGeneration(supabase, userId, data.generation_id);
  if (genState.error) return fail(genState.error);
  const generation = genState.generation;

  const dayRes = await loadDay(supabase, userId, data.day_id);
  if (dayRes.error) return fail(dayRes.notFound ? "Plan day not found." : dayRes.error);
  if (dayRes.day.generation_id !== generation.id) {
    return fail("Plan day not found.");
  }

  const { data: updated, error } = await supabase
    .from("study_plan_days")
    .update({ is_locked: Boolean(data.locked) })
    .eq("id", data.day_id)
    .eq("user_id", userId)
    .eq("generation_id", generation.id)
    .select("id, is_locked")
    .maybeSingle();
  if (error || !updated) {
    console.error("[plans] day lock update failed:", error?.code, error?.message);
    return fail("Could not change the day lock. Try again.");
  }

  revalidatePlanPaths(generation.id, generation.goal_id);
  return {
    ok: true,
    day: updated,
    message: updated.is_locked
      ? "Day locked. It stays the same when you regenerate the plan."
      : "Day unlocked.",
  };
}

export async function excludePlanTopic(input) {
  const parsed = planExcludeTopicSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;
  const genState = await loadProposedGeneration(supabase, userId, data.generation_id);
  if (genState.error) return fail(genState.error);
  const generation = genState.generation;

  const topicRes = await fetchOwned(supabase, "topics", data.topic_id, userId, "id, goal_id, name");
  if (topicRes.error) return fail("Could not load the topic. Try again.");
  if (!topicRes.row || topicRes.row.goal_id !== generation.goal_id) {
    return fail("That topic is not part of this goal.");
  }
  const topic = topicRes.row;
  const parameters = generation.parameters ?? {};
  const currentIncluded = Array.isArray(parameters.included_topic_ids)
    ? parameters.included_topic_ids
    : [];

  if (!currentIncluded.includes(topic.id)) {
    return {
      ok: true,
      topicId: topic.id,
      removed: 0,
      included_topic_ids: currentIncluded,
      message: `"${topic.name}" is already left out of this plan.`,
    };
  }

  const daysRes = await supabase
    .from("study_plan_days")
    .select("id, is_locked")
    .eq("user_id", userId)
    .eq("generation_id", generation.id);
  if (daysRes.error) return fail("Could not load the plan days. Try again.");
  const dayIds = (daysRes.data ?? []).map((day) => day.id);
  const lockedDayIds = new Set(
    (daysRes.data ?? []).filter((day) => day.is_locked).map((day) => day.id),
  );

  const itemIds = [];
  for (const part of chunk(dayIds, 50)) {
    const { data: rows, error } = await supabase
      .from("study_plan_items")
      .select("id, plan_day_id")
      .eq("user_id", userId)
      .eq("topic_id", topic.id)
      .in("plan_day_id", part);
    if (error) return fail("Could not load the topic's items. Try again.");
    for (const row of rows ?? []) {
      if (lockedDayIds.has(row.plan_day_id)) {
        return fail("This topic has sessions on a locked day. Unlock the day before you exclude the topic.");
      }
      itemIds.push(row.id);
    }
  }

  const nextIncluded = currentIncluded.filter((id) => id !== topic.id);
  const nextParameters = { ...parameters, included_topic_ids: nextIncluded };

  // Store the exclusion first, so a failed delete never leaves hidden edits
  // inconsistent with what a regeneration would include.
  const { error: paramError } = await supabase
    .from("ai_plan_generations")
    .update({ parameters: nextParameters })
    .eq("id", generation.id)
    .eq("user_id", userId);
  if (paramError) {
    console.error("[plans] exclude parameters update failed:", paramError.code, paramError.message);
    return fail("Could not update the proposal. Try again.");
  }

  let deleteError = null;
  for (const part of chunk(itemIds, 100)) {
    const { error } = await supabase
      .from("study_plan_items")
      .delete()
      .eq("user_id", userId)
      .eq("topic_id", topic.id)
      .in("id", part);
    if (error) {
      deleteError = error;
      break;
    }
  }
  if (deleteError) {
    console.error("[plans] exclude item delete failed:", deleteError.code, deleteError.message);
    const { error: revertError } = await supabase
      .from("ai_plan_generations")
      .update({ parameters })
      .eq("id", generation.id)
      .eq("user_id", userId);
    if (revertError) {
      console.error("[plans] exclude revert failed:", revertError.code, revertError.message);
    }
    return fail("Could not remove the topic's items. Try again.");
  }

  await refreshGenerationTotal(supabase, userId, generation.id);
  revalidatePlanPaths(generation.id, generation.goal_id);
  return {
    ok: true,
    topicId: topic.id,
    removed: itemIds.length,
    included_topic_ids: nextIncluded,
    message:
      itemIds.length > 0
        ? `"${topic.name}" was left out of this plan. ${itemIds.length} ${
            itemIds.length === 1 ? "item was" : "items were"
          } removed.`
        : `"${topic.name}" was left out of this plan.`,
  };
}

// ---------------------------------------------------------------------------
// Discard and approve
// ---------------------------------------------------------------------------

export async function discardPlan(input) {
  const parsed = planGenerationIdSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const genId = parsed.data.generation_id;
  const genRes = await fetchOwned(supabase, "ai_plan_generations", genId, userId, "id, status, goal_id");
  if (genRes.error) return fail("Could not load the plan proposal. Try again.");
  if (!genRes.row) return fail("Plan proposal not found.");
  if (genRes.row.status !== "proposed") {
    return fail("Only a draft proposal can be discarded. Approved plans stay in your history.");
  }

  const { data: deleted, error } = await supabase
    .from("ai_plan_generations")
    .delete()
    .eq("id", genId)
    .eq("user_id", userId)
    .eq("status", "proposed")
    .select("id")
    .maybeSingle();
  if (error) {
    console.error("[plans] discard failed:", error.code, error.message);
    return fail("Could not discard the proposal. Try again.");
  }
  if (!deleted) return fail("This plan was already approved or discarded. Reload the page.");

  revalidatePlanPaths(null, genRes.row.goal_id);
  return {
    ok: true,
    goalId: genRes.row.goal_id,
    message: "Draft proposal discarded. Your planner tasks were not changed.",
  };
}

/**
 * Save an approved proposal as real study tasks. This is the ONLY action that
 * writes plan items into study_tasks. It requires an explicit approval click
 * from the student (the approval dialog), checks ownership again and keeps
 * completed and locked tasks untouched.
 */
export async function approvePlan(input) {
  const parsed = planApproveSchema.safeParse(input);
  if (!parsed.success) {
    return fail("Check the highlighted fields.", fieldErrors(parsed.error));
  }
  const ctx = await getActionContext();
  if (ctx.error) return fail(ctx.error);

  const { supabase, userId } = ctx;
  const data = parsed.data;

  const genRes = await fetchOwned(
    supabase,
    "ai_plan_generations",
    data.generation_id,
    userId,
    "id, status, goal_id, parameters, total_estimated_minutes",
  );
  if (genRes.error) return fail("Could not load the plan proposal. Try again.");
  const generation = genRes.row;
  if (!generation) return fail("Plan proposal not found.");
  if (generation.status === "approved") {
    return fail("This plan is already approved. Open your planner to see its tasks.");
  }
  if (generation.status !== "proposed") {
    return fail("This proposal can no longer be approved.");
  }

  const goalRes = await fetchOwned(
    supabase,
    "academic_goals",
    generation.goal_id,
    userId,
    "id, title, start_date, deadline",
  );
  if (goalRes.error) return fail("Could not load the goal. Try again.");
  if (!goalRes.row) return fail("The goal for this plan was not found.");

  const daysRes = await supabase
    .from("study_plan_days")
    .select("id, plan_date")
    .eq("user_id", userId)
    .eq("generation_id", generation.id)
    .order("plan_date", { ascending: true });
  if (daysRes.error) return fail("Could not load the plan days. Try again.");
  const days = daysRes.data ?? [];
  if (days.length === 0) {
    return fail("This proposal has no days. Regenerate it or discard it.");
  }

  const itemsByDay = new Map();
  for (const part of chunk(days.map((day) => day.id), 50)) {
    const { data: rows, error } = await supabase
      .from("study_plan_items")
      .select("id, plan_day_id, topic_id, task_title, task_type, estimated_minutes, priority, position")
      .eq("user_id", userId)
      .in("plan_day_id", part)
      .order("position", { ascending: true });
    if (error) return fail("Could not load the plan items. Try again.");
    for (const row of rows ?? []) {
      if (!itemsByDay.has(row.plan_day_id)) itemsByDay.set(row.plan_day_id, []);
      itemsByDay.get(row.plan_day_id).push(row);
    }
  }

  const contextRes = await loadGoalPlanContext(supabase, userId, generation.goal_id);
  if (contextRes.error) return fail("Could not load the goal topics. Try again.");
  if (!contextRes.data) return fail("The goal for this plan was not found.");
  const goalTopicById = new Map(contextRes.data.topics.map((topic) => [topic.id, topic]));

  const items = [];
  for (const day of days) {
    for (const raw of itemsByDay.get(day.id) ?? []) {
      const checked = planStoredItemSchema.safeParse(raw);
      if (!checked.success) {
        return fail("Some items in this proposal are not valid. Reload the page, edit them and try again.");
      }
      const item = checked.data;
      const topic = item.topic_id ? goalTopicById.get(item.topic_id) ?? null : null;
      items.push({
        itemId: item.id,
        plan_date: day.plan_date,
        topic_id: topic ? item.topic_id : null,
        subject_id: topic ? topic.subject_id : null,
        title: item.task_title,
        task_type: item.task_type,
        estimated_minutes: item.estimated_minutes,
        priority: item.priority,
      });
    }
  }

  if (items.length === 0) {
    return fail("Add at least one item before you approve the plan.");
  }

  const targetDeadline = parseDateOnly(generation.parameters?.target_deadline ?? "")
    ? generation.parameters.target_deadline
    : null;

  const saved = await saveApprovedPlan(supabase, userId, {
    generation,
    goal: goalRes.row,
    items,
    replaceExisting: Boolean(data.replace_existing),
    updateDeadline: Boolean(data.update_goal_deadline),
    targetDeadline,
  });
  if (!saved.ok) return fail(saved.message);

  revalidatePlanPaths(generation.id, goalRes.row.id);

  const sentences = [
    `Plan saved. ${saved.tasksCreated} ${saved.tasksCreated === 1 ? "task" : "tasks"} added to your planner.`,
  ];
  if (saved.replaced > 0) {
    sentences.push(
      `${saved.replaced} earlier plan ${saved.replaced === 1 ? "task was" : "tasks were"} replaced.`,
    );
  }
  if (saved.deadlineUpdated) sentences.push("The goal deadline was updated.");

  return {
    ok: true,
    tasksCreated: saved.tasksCreated,
    replaced: saved.replaced,
    deadlineUpdated: saved.deadlineUpdated,
    warnings: saved.warnings ?? [],
    message: sentences.join(" "),
  };
}
