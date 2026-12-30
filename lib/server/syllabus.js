import "server-only";

import { SUBJECT_COLOR_VALUES } from "@/lib/validation/subjects";

/**
 * Server-side syllabus structure helpers.
 *
 * Row Level Security already hides other users' rows. Every write here also
 * filters by the verified user id, and linked ids are checked against the
 * rows that belong to the signed-in user.
 */

const INSERT_CHUNK = 200;
const UPDATE_BATCH = 20;
const DELETE_CHUNK = 100;

const INVALID_CHECKLIST_MESSAGE =
  "The checklist changed while you were editing. Reload the page and try again.";

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

async function insertReturning(supabase, table, rows, select) {
  const out = [];
  for (const part of chunk(rows, INSERT_CHUNK)) {
    const { data, error } = await supabase.from(table).insert(part).select(select);
    if (error) return { data: null, error };
    out.push(...(data ?? []));
  }
  return { data: out, error: null };
}

async function insertOnly(supabase, table, rows) {
  for (const part of chunk(rows, INSERT_CHUNK)) {
    const { error } = await supabase.from(table).insert(part);
    if (error) return error;
  }
  return null;
}

async function runBatched(items, size, fn) {
  for (const part of chunk(items, size)) {
    const results = await Promise.all(part.map((item) => fn(item)));
    const failed = results.find((result) => result?.error);
    if (failed) return failed.error;
  }
  return null;
}

async function deleteInChunks(supabase, table, userId, column, ids) {
  for (const part of chunk(ids, DELETE_CHUNK)) {
    const { error } = await supabase
      .from(table)
      .delete()
      .eq("user_id", userId)
      .in(column, part);
    if (error) return error;
  }
  return null;
}

function describeWriteError(error) {
  if (error?.code === "23505") {
    return "Two subjects, chapters or topics in the same place have the same name. Rename one, reload the page and try again.";
  }
  return null;
}

function sameList(a, b) {
  const left = Array.isArray(a) ? a : [];
  const right = Array.isArray(b) ? b : [];
  if (left.length !== right.length) return false;
  for (let i = 0; i < left.length; i += 1) {
    if (left[i] !== right[i]) return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Replace the whole structure (used by AI analysis)
// ---------------------------------------------------------------------------

/**
 * Delete the current checklist and write the validated AI result.
 * Selections from an earlier draft are not kept: a fresh analysis starts with
 * every topic selected so the student can deselect what they do not want.
 */
export async function replaceSyllabusStructure(supabase, userId, syllabusId, analysis) {
  const { error: clearError } = await supabase
    .from("syllabus_subjects")
    .delete()
    .eq("user_id", userId)
    .eq("syllabus_id", syllabusId);
  if (clearError) {
    console.error("[syllabus] clear structure failed:", clearError.code, clearError.message);
    return { ok: false, message: "Could not replace the old checklist. Try again." };
  }

  const subjects = analysis?.subjects ?? [];
  if (subjects.length === 0) return { ok: true, topicCount: 0 };

  const cleanup = async () => {
    try {
      await supabase
        .from("syllabus_subjects")
        .delete()
        .eq("user_id", userId)
        .eq("syllabus_id", syllabusId);
    } catch {
      // Ignore cleanup errors.
    }
  };

  const subjectRows = subjects.map((subject, index) => ({
    user_id: userId,
    syllabus_id: syllabusId,
    name: subject.name,
    position: index,
  }));
  const subjectInsert = await insertReturning(
    supabase,
    "syllabus_subjects",
    subjectRows,
    "id, position",
  );
  if (subjectInsert.error) {
    console.error("[syllabus] insert subjects failed:", subjectInsert.error.code, subjectInsert.error.message);
    await cleanup();
    return { ok: false, message: "Could not save the extracted subjects. Try again." };
  }
  const subjectIdByPosition = new Map(subjectInsert.data.map((row) => [row.position, row.id]));

  const chapterRows = [];
  subjects.forEach((subject, subjectIndex) => {
    const subjectId = subjectIdByPosition.get(subjectIndex);
    (subject.chapters ?? []).forEach((chapter, chapterIndex) => {
      chapterRows.push({
        user_id: userId,
        syllabus_subject_id: subjectId,
        name: chapter.name,
        position: chapterIndex,
      });
    });
  });

  const chapterIdByKey = new Map();
  if (chapterRows.length > 0) {
    const chapterInsert = await insertReturning(
      supabase,
      "syllabus_chapters",
      chapterRows,
      "id, syllabus_subject_id, position",
    );
    if (chapterInsert.error) {
      console.error("[syllabus] insert chapters failed:", chapterInsert.error.code, chapterInsert.error.message);
      await cleanup();
      return { ok: false, message: "Could not save the extracted chapters. Try again." };
    }
    for (const row of chapterInsert.data) {
      chapterIdByKey.set(`${row.syllabus_subject_id}:${row.position}`, row.id);
    }
  }

  const topicRows = [];
  subjects.forEach((subject, subjectIndex) => {
    const subjectId = subjectIdByPosition.get(subjectIndex);
    (subject.chapters ?? []).forEach((chapter, chapterIndex) => {
      const chapterId = chapterIdByKey.get(`${subjectId}:${chapterIndex}`);
      (chapter.topics ?? []).forEach((topic, topicIndex) => {
        topicRows.push({
          user_id: userId,
          syllabus_chapter_id: chapterId,
          name: topic.name,
          subtopics: topic.subtopics ?? [],
          weightage: topic.weightage ?? null,
          importance: topic.importance ?? null,
          difficulty: topic.difficulty ?? null,
          is_uncertain: Boolean(topic.uncertain),
          is_selected: true,
          position: topicIndex,
        });
      });
    });
  });

  if (topicRows.length > 0) {
    const topicError = await insertOnly(supabase, "syllabus_topics", topicRows);
    if (topicError) {
      console.error("[syllabus] insert topics failed:", topicError.code, topicError.message);
      await cleanup();
      return { ok: false, message: "Could not save the extracted topics. Try again." };
    }
  }

  return { ok: true, topicCount: topicRows.length };
}

// ---------------------------------------------------------------------------
// Sync the reviewed checklist (keeps existing topic ids so goal links stay)
// ---------------------------------------------------------------------------

/**
 * Save the student's checklist changes without deleting and recreating rows.
 * Existing ids are updated, removed rows are deleted, new rows are inserted.
 *
 * Returns { ok: true, topics } where topics lists every saved topic in order
 * together with its subject and chapter name. On failure returns
 * { ok: false, message }.
 */
export async function syncSyllabusStructure(
  supabase,
  userId,
  syllabusId,
  existingTree,
  payloadSubjects,
) {
  const existingSubjects = new Map((existingTree ?? []).map((subject) => [subject.id, subject]));
  const existingChapters = new Map();
  for (const subject of existingTree ?? []) {
    for (const chapter of subject.chapters ?? []) {
      existingChapters.set(chapter.id, {
        subjectId: subject.id,
        name: chapter.name,
        position: chapter.position ?? 0,
        topics: new Map((chapter.topics ?? []).map((topic) => [topic.id, topic])),
      });
    }
  }

  // 1. Every supplied id must exist in this syllabus under the right parent.
  for (const subject of payloadSubjects) {
    if (subject.id && !existingSubjects.has(subject.id)) {
      return { ok: false, message: INVALID_CHECKLIST_MESSAGE };
    }
    for (const chapter of subject.chapters ?? []) {
      if (chapter.id) {
        const info = existingChapters.get(chapter.id);
        if (!info || !subject.id || info.subjectId !== subject.id) {
          return { ok: false, message: INVALID_CHECKLIST_MESSAGE };
        }
      }
      for (const topic of chapter.topics ?? []) {
        if (topic.id) {
          const info = existingChapters.get(chapter.id);
          if (!info || !info.topics.has(topic.id)) {
            return { ok: false, message: INVALID_CHECKLIST_MESSAGE };
          }
        }
      }
    }
  }

  const keptSubjectIds = new Set(payloadSubjects.map((s) => s.id).filter(Boolean));
  const keptChapterIds = new Set();
  const keptTopicIds = new Set();
  for (const subject of payloadSubjects) {
    for (const chapter of subject.chapters ?? []) {
      if (chapter.id) keptChapterIds.add(chapter.id);
      for (const topic of chapter.topics ?? []) {
        if (topic.id) keptTopicIds.add(topic.id);
      }
    }
  }

  // 2. Deletions first, so a new item can reuse the name of a deleted one.
  const removedSubjectIds = [...existingSubjects.keys()].filter((id) => !keptSubjectIds.has(id));
  let error = await deleteInChunks(supabase, "syllabus_subjects", userId, "id", removedSubjectIds);
  if (error) {
    console.error("[syllabus] delete subjects failed:", error.code, error.message);
    return { ok: false, message: "Could not remove a deleted subject. Reload the page and try again." };
  }

  const removedChapterIds = [...existingChapters.keys()].filter(
    (id) =>
      !keptChapterIds.has(id) && keptSubjectIds.has(existingChapters.get(id).subjectId),
  );
  error = await deleteInChunks(supabase, "syllabus_chapters", userId, "id", removedChapterIds);
  if (error) {
    console.error("[syllabus] delete chapters failed:", error.code, error.message);
    return { ok: false, message: "Could not remove a deleted chapter. Reload the page and try again." };
  }

  const removedTopicIds = [];
  for (const [chapterId, info] of existingChapters) {
    if (!keptChapterIds.has(chapterId)) continue;
    for (const topicId of info.topics.keys()) {
      if (!keptTopicIds.has(topicId)) removedTopicIds.push(topicId);
    }
  }
  error = await deleteInChunks(supabase, "syllabus_topics", userId, "id", removedTopicIds);
  if (error) {
    console.error("[syllabus] delete topics failed:", error.code, error.message);
    return { ok: false, message: "Could not remove a deleted topic. Reload the page and try again." };
  }

  // 3. Updates for existing rows, only when a field really changed.
  const subjectUpdates = [];
  const chapterUpdates = [];
  const topicUpdates = [];

  payloadSubjects.forEach((subject, subjectIndex) => {
    if (subject.id) {
      const old = existingSubjects.get(subject.id);
      if (old.name !== subject.name || (old.position ?? 0) !== subjectIndex) {
        subjectUpdates.push({ id: subject.id, name: subject.name, position: subjectIndex });
      }
    }
    (subject.chapters ?? []).forEach((chapter, chapterIndex) => {
      if (chapter.id) {
        const info = existingChapters.get(chapter.id);
        if (info.name !== chapter.name || info.position !== chapterIndex) {
          chapterUpdates.push({ id: chapter.id, name: chapter.name, position: chapterIndex });
        }
      }
      (chapter.topics ?? []).forEach((topic, topicIndex) => {
        if (!topic.id) return;
        const old = existingChapters.get(chapter.id)?.topics.get(topic.id);
        if (!old) return;
        const changed =
          old.name !== topic.name ||
          !sameList(old.subtopics, topic.subtopics) ||
          (old.weightage ?? null) !== (topic.weightage ?? null) ||
          (old.importance ?? null) !== (topic.importance ?? null) ||
          (old.difficulty ?? null) !== (topic.difficulty ?? null) ||
          Boolean(old.is_uncertain) !== Boolean(topic.uncertain) ||
          Boolean(old.is_selected) !== Boolean(topic.selected) ||
          (old.position ?? 0) !== topicIndex;
        if (changed) {
          topicUpdates.push({
            id: topic.id,
            name: topic.name,
            subtopics: topic.subtopics ?? [],
            weightage: topic.weightage ?? null,
            importance: topic.importance ?? null,
            difficulty: topic.difficulty ?? null,
            is_uncertain: Boolean(topic.uncertain),
            is_selected: Boolean(topic.selected),
            position: topicIndex,
          });
        }
      });
    });
  });

  const runUpdates = (table, rows) =>
    runBatched(rows, UPDATE_BATCH, async (row) => {
      const { id, ...rest } = row;
      const { error: updateError } = await supabase
        .from(table)
        .update(rest)
        .eq("id", id)
        .eq("user_id", userId);
      return { error: updateError };
    });

  for (const [table, rows] of [
    ["syllabus_subjects", subjectUpdates],
    ["syllabus_chapters", chapterUpdates],
    ["syllabus_topics", topicUpdates],
  ]) {
    const updateError = await runUpdates(table, rows);
    if (updateError) {
      console.error(`[syllabus] update ${table} failed:`, updateError.code, updateError.message);
      return {
        ok: false,
        message:
          describeWriteError(updateError) ||
          "Could not save your checklist changes. Reload the page and try again.",
      };
    }
  }

  // 4. Inserts for new rows. Positions are unique inside each parent, so
  // returned rows can be mapped back by parent id and position.
  const subjectIdsByIndex = new Map();
  payloadSubjects.forEach((subject, index) => {
    if (subject.id) subjectIdsByIndex.set(index, subject.id);
  });

  const newSubjectRows = [];
  payloadSubjects.forEach((subject, index) => {
    if (!subject.id) {
      newSubjectRows.push({
        user_id: userId,
        syllabus_id: syllabusId,
        name: subject.name,
        position: index,
      });
    }
  });
  if (newSubjectRows.length > 0) {
    const inserted = await insertReturning(
      supabase,
      "syllabus_subjects",
      newSubjectRows,
      "id, position",
    );
    if (inserted.error) {
      console.error("[syllabus] insert subject failed:", inserted.error.code, inserted.error.message);
      return {
        ok: false,
        message:
          describeWriteError(inserted.error) ||
          "Could not add the new subject. Reload the page and try again.",
      };
    }
    for (const row of inserted.data) subjectIdsByIndex.set(row.position, row.id);
  }

  const chapterIdsByPath = new Map();
  const newChapterRows = [];
  payloadSubjects.forEach((subject, subjectIndex) => {
    (subject.chapters ?? []).forEach((chapter, chapterIndex) => {
      if (chapter.id) {
        chapterIdsByPath.set(`${subjectIndex}:${chapterIndex}`, chapter.id);
      } else {
        newChapterRows.push({
          user_id: userId,
          syllabus_subject_id: subjectIdsByIndex.get(subjectIndex),
          name: chapter.name,
          position: chapterIndex,
        });
      }
    });
  });
  if (newChapterRows.length > 0) {
    const inserted = await insertReturning(
      supabase,
      "syllabus_chapters",
      newChapterRows,
      "id, syllabus_subject_id, position",
    );
    if (inserted.error) {
      console.error("[syllabus] insert chapter failed:", inserted.error.code, inserted.error.message);
      return {
        ok: false,
        message:
          describeWriteError(inserted.error) ||
          "Could not add the new chapter. Reload the page and try again.",
      };
    }
    const insertedByKey = new Map(
      inserted.data.map((row) => [`${row.syllabus_subject_id}:${row.position}`, row.id]),
    );
    payloadSubjects.forEach((subject, subjectIndex) => {
      const subjectId = subjectIdsByIndex.get(subjectIndex);
      (subject.chapters ?? []).forEach((chapter, chapterIndex) => {
        if (chapter.id) return;
        const id = insertedByKey.get(`${subjectId}:${chapterIndex}`);
        if (id) chapterIdsByPath.set(`${subjectIndex}:${chapterIndex}`, id);
      });
    });
  }

  const topicIdsByPath = new Map();
  const newTopicRows = [];
  payloadSubjects.forEach((subject, subjectIndex) => {
    (subject.chapters ?? []).forEach((chapter, chapterIndex) => {
      const chapterId = chapterIdsByPath.get(`${subjectIndex}:${chapterIndex}`);
      (chapter.topics ?? []).forEach((topic, topicIndex) => {
        if (topic.id) {
          topicIdsByPath.set(`${subjectIndex}:${chapterIndex}:${topicIndex}`, topic.id);
        } else {
          newTopicRows.push({
            user_id: userId,
            syllabus_chapter_id: chapterId,
            name: topic.name,
            subtopics: topic.subtopics ?? [],
            weightage: topic.weightage ?? null,
            importance: topic.importance ?? null,
            difficulty: topic.difficulty ?? null,
            is_uncertain: Boolean(topic.uncertain),
            is_selected: Boolean(topic.selected),
            position: topicIndex,
          });
        }
      });
    });
  });
  if (newTopicRows.length > 0) {
    const inserted = await insertReturning(
      supabase,
      "syllabus_topics",
      newTopicRows,
      "id, syllabus_chapter_id, position",
    );
    if (inserted.error) {
      console.error("[syllabus] insert topic failed:", inserted.error.code, inserted.error.message);
      return {
        ok: false,
        message:
          describeWriteError(inserted.error) ||
          "Could not add the new topic. Reload the page and try again.",
      };
    }
    const insertedByKey = new Map(
      inserted.data.map((row) => [`${row.syllabus_chapter_id}:${row.position}`, row.id]),
    );
    payloadSubjects.forEach((subject, subjectIndex) => {
      (subject.chapters ?? []).forEach((chapter, chapterIndex) => {
        const chapterId = chapterIdsByPath.get(`${subjectIndex}:${chapterIndex}`);
        (chapter.topics ?? []).forEach((topic, topicIndex) => {
          if (topic.id) return;
          const id = insertedByKey.get(`${chapterId}:${topicIndex}`);
          if (id) topicIdsByPath.set(`${subjectIndex}:${chapterIndex}:${topicIndex}`, id);
        });
      });
    });
  }

  const topics = [];
  payloadSubjects.forEach((subject, subjectIndex) => {
    (subject.chapters ?? []).forEach((chapter, chapterIndex) => {
      (chapter.topics ?? []).forEach((topic, topicIndex) => {
        const id = topicIdsByPath.get(`${subjectIndex}:${chapterIndex}:${topicIndex}`);
        if (!id) return;
        topics.push({
          id,
          subjectName: subject.name,
          chapterName: chapter.name,
          name: topic.name,
          subtopics: topic.subtopics ?? [],
          weightage: topic.weightage ?? null,
          importance: topic.importance ?? null,
          difficulty: topic.difficulty ?? null,
          uncertain: Boolean(topic.uncertain),
          selected: Boolean(topic.selected),
        });
      });
    });
  });

  return { ok: true, topics };
}

// ---------------------------------------------------------------------------
// Link selected syllabus topics to an academic goal
// ---------------------------------------------------------------------------

/**
 * Copy the selected syllabus topics into the goal as real topics, so the
 * planner and progress use them.
 *
 * Rules:
 * - A goal subject is matched by name (case-insensitive) or created.
 * - A goal topic already linked to the syllabus topic is left unchanged.
 * - A goal topic with the same name in the same subject is linked instead of
 *   duplicated.
 * - A deselected topic's goal topic is removed only when it has no tasks.
 *   Topics with tasks stay, so study history is never deleted.
 * - goal_syllabus_topics mirrors the selection for this goal.
 */
export async function syncGoalFromSyllabus(
  supabase,
  userId,
  { goalId, syllabusId, topics },
) {
  const savedTopics = topics ?? [];
  const selected = savedTopics.filter((topic) => topic.selected);
  const syllabusTopicIds = new Set(savedTopics.map((topic) => topic.id));
  const selectedIds = new Set(selected.map((topic) => topic.id));

  const [subjectsRes, goalTopicsRes, tasksRes] = await Promise.all([
    supabase
      .from("subjects")
      .select("id, name, position")
      .eq("user_id", userId)
      .eq("goal_id", goalId),
    supabase
      .from("topics")
      .select("id, subject_id, name, syllabus_topic_id, position")
      .eq("user_id", userId)
      .eq("goal_id", goalId),
    supabase
      .from("study_tasks")
      .select("topic_id")
      .eq("user_id", userId)
      .eq("goal_id", goalId)
      .not("topic_id", "is", null),
  ]);
  const loadError = subjectsRes.error || goalTopicsRes.error || tasksRes.error;
  if (loadError) {
    console.error("[syllabus] goal link load failed:", loadError.code, loadError.message);
    return { ok: false, message: "Could not load the goal's current subjects and topics." };
  }

  const goalSubjects = subjectsRes.data ?? [];
  const goalTopics = goalTopicsRes.data ?? [];
  const taskTopicIds = new Set((tasksRes.data ?? []).map((row) => row.topic_id).filter(Boolean));

  const subjectByName = new Map(goalSubjects.map((s) => [String(s.name).trim().toLowerCase(), s]));
  const linkedBySyllabusId = new Map(
    goalTopics.filter((t) => t.syllabus_topic_id).map((t) => [t.syllabus_topic_id, t]),
  );
  const topicByNameInSubject = new Map(
    goalTopics.map((t) => [`${t.subject_id}:${String(t.name).trim().toLowerCase()}`, { ...t }]),
  );

  let nextSubjectPosition =
    goalSubjects.reduce((max, s) => Math.max(max, Number(s.position) || 0), -1) + 1;
  let nextTopicPosition =
    goalTopics.reduce((max, t) => Math.max(max, Number(t.position) || 0), -1) + 1;
  let colorIndex = goalSubjects.length;

  const newTopicRows = [];
  const linkUpdates = [];
  let createdSubjects = 0;

  for (const topic of selected) {
    const subjectName = String(topic.subjectName ?? "").trim().slice(0, 80) || "General";
    const subjectKey = subjectName.toLowerCase();
    let subject = subjectByName.get(subjectKey);
    if (!subject) {
      const color = SUBJECT_COLOR_VALUES[colorIndex % SUBJECT_COLOR_VALUES.length];
      colorIndex += 1;
      const { data: inserted, error: subjectError } = await supabase
        .from("subjects")
        .insert({
          user_id: userId,
          goal_id: goalId,
          name: subjectName,
          color,
          position: nextSubjectPosition,
        })
        .select("id, name, position")
        .single();
      if (subjectError || !inserted) {
        console.error("[syllabus] goal subject insert failed:", subjectError?.code, subjectError?.message);
        return { ok: false, message: `Could not add the subject "${subjectName}" to the goal.` };
      }
      nextSubjectPosition += 1;
      subject = inserted;
      subjectByName.set(subjectKey, subject);
      createdSubjects += 1;
    }

    if (linkedBySyllabusId.has(topic.id)) continue;

    const topicName = String(topic.name ?? "").trim().slice(0, 160) || "Untitled topic";
    const nameKey = `${subject.id}:${topicName.toLowerCase()}`;
    const sameName = topicByNameInSubject.get(nameKey);
    if (sameName) {
      if (!sameName.syllabus_topic_id) {
        linkUpdates.push({
          id: sameName.id,
          payload: {
            syllabus_topic_id: topic.id,
            chapter_name: String(topic.chapterName ?? "").trim().slice(0, 120) || null,
          },
        });
        sameName.syllabus_topic_id = topic.id;
      }
      continue;
    }

    newTopicRows.push({
      user_id: userId,
      goal_id: goalId,
      subject_id: subject.id,
      syllabus_topic_id: topic.id,
      chapter_name: String(topic.chapterName ?? "").trim().slice(0, 120) || null,
      name: topicName,
      difficulty: topic.difficulty ?? null,
      importance: topic.importance ?? null,
      position: nextTopicPosition,
    });
    nextTopicPosition += 1;
    topicByNameInSubject.set(nameKey, { id: null, subject_id: subject.id, name: topicName, syllabus_topic_id: topic.id });
  }

  const linkError = await runBatched(linkUpdates, UPDATE_BATCH, async (update) => {
    const { error: updateError } = await supabase
      .from("topics")
      .update(update.payload)
      .eq("id", update.id)
      .eq("user_id", userId);
    return { error: updateError };
  });
  if (linkError) {
    console.error("[syllabus] goal topic link failed:", linkError.code, linkError.message);
    return { ok: false, message: "Could not link an existing goal topic to the syllabus." };
  }

  if (newTopicRows.length > 0) {
    const insertError = await insertOnly(supabase, "topics", newTopicRows);
    if (insertError) {
      console.error("[syllabus] goal topic insert failed:", insertError.code, insertError.message);
      return { ok: false, message: "Could not add the selected topics to the goal." };
    }
  }

  // Deselected topics: keep goal topics that have tasks, remove the rest.
  const toDelete = [];
  for (const goalTopic of goalTopics) {
    if (!goalTopic.syllabus_topic_id) continue;
    if (!syllabusTopicIds.has(goalTopic.syllabus_topic_id)) continue;
    if (selectedIds.has(goalTopic.syllabus_topic_id)) continue;
    if (taskTopicIds.has(goalTopic.id)) continue;
    toDelete.push(goalTopic.id);
  }
  if (toDelete.length > 0) {
    const deleteError = await deleteInChunks(supabase, "topics", userId, "id", toDelete);
    if (deleteError) {
      console.error("[syllabus] goal topic cleanup failed:", deleteError.code, deleteError.message);
      return { ok: false, message: "Could not remove a deselected topic from the goal." };
    }
  }

  // Mirror the selection for this goal (one current syllabus per goal).
  const { error: selectionDeleteError } = await supabase
    .from("goal_syllabus_topics")
    .delete()
    .eq("user_id", userId)
    .eq("goal_id", goalId);
  if (selectionDeleteError) {
    console.error("[syllabus] goal selection clear failed:", selectionDeleteError.code, selectionDeleteError.message);
    return { ok: false, message: "Could not update the goal's topic selection." };
  }
  if (selected.length > 0) {
    const selectionError = await insertOnly(
      supabase,
      "goal_syllabus_topics",
      selected.map((topic) => ({
        user_id: userId,
        goal_id: goalId,
        syllabus_topic_id: topic.id,
        selected: true,
      })),
    );
    if (selectionError) {
      console.error("[syllabus] goal selection insert failed:", selectionError.code, selectionError.message);
      return { ok: false, message: "Could not save the selected topics for the goal." };
    }
  }

  const { error: goalError } = await supabase
    .from("academic_goals")
    .update({ syllabus_id: syllabusId })
    .eq("id", goalId)
    .eq("user_id", userId);
  if (goalError) {
    console.error("[syllabus] goal link update failed:", goalError.code, goalError.message);
    return { ok: false, message: "Could not link the syllabus to the goal." };
  }

  return {
    ok: true,
    addedTopics: newTopicRows.length,
    linkedTopics: linkUpdates.length,
    createdSubjects,
    removedTopics: toDelete.length,
  };
}
