import "server-only";

/**
 * Read-only data loaders for the syllabus module. Every query is limited to
 * the signed-in user; RLS enforces the same rule in the database.
 */

const SYLLABUS_LIST_COLUMNS =
  "id, title, exam_name, goal_id, source_file_path, source_file_name, source_file_size, extraction_confidence, status, page_count, ai_provider, ai_model, analyzed_at, created_at, updated_at";

const SYLLABUS_DETAIL_COLUMNS = `${SYLLABUS_LIST_COLUMNS}, extracted_text, analysis_notes`;

function toLoadError(error) {
  return error ? { code: error.code, message: error.message } : null;
}

function chunkIds(ids, size = 100) {
  const out = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

function groupBy(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const value = row[key];
    if (!map.has(value)) map.set(value, []);
    map.get(value).push(row);
  }
  return map;
}

async function selectInChunks(supabase, table, columns, column, ids, userId) {
  const rows = [];
  for (const part of chunkIds(ids)) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .eq("user_id", userId)
      .in(column, part);
    if (error) return { data: null, error };
    rows.push(...(data ?? []));
  }
  return { data: rows, error: null };
}

/**
 * Full subject -> chapter -> topic tree for one syllabus.
 * Each topic carries is_selected and is_uncertain from the review checklist.
 */
export async function loadSyllabusTree(supabase, userId, syllabusId) {
  const subjectsRes = await supabase
    .from("syllabus_subjects")
    .select("id, name, position")
    .eq("user_id", userId)
    .eq("syllabus_id", syllabusId);
  if (subjectsRes.error) return { data: null, error: toLoadError(subjectsRes.error) };
  const subjects = [...(subjectsRes.data ?? [])].sort(
    (a, b) => (a.position ?? 0) - (b.position ?? 0),
  );
  if (subjects.length === 0) return { data: [], error: null };

  const chaptersRes = await selectInChunks(
    supabase,
    "syllabus_chapters",
    "id, syllabus_subject_id, name, position",
    "syllabus_subject_id",
    subjects.map((subject) => subject.id),
    userId,
  );
  if (chaptersRes.error) return { data: null, error: toLoadError(chaptersRes.error) };
  const chapters = chaptersRes.data ?? [];

  let topics = [];
  if (chapters.length > 0) {
    const topicsRes = await selectInChunks(
      supabase,
      "syllabus_topics",
      "id, syllabus_chapter_id, name, subtopics, weightage, importance, difficulty, is_uncertain, is_selected, position",
      "syllabus_chapter_id",
      chapters.map((chapter) => chapter.id),
      userId,
    );
    if (topicsRes.error) return { data: null, error: toLoadError(topicsRes.error) };
    topics = topicsRes.data ?? [];
  }

  const topicsByChapter = groupBy(topics, "syllabus_chapter_id");
  const chaptersBySubject = groupBy(chapters, "syllabus_subject_id");

  const tree = subjects.map((subject) => ({
    id: subject.id,
    name: subject.name,
    position: subject.position ?? 0,
    chapters: [...(chaptersBySubject.get(subject.id) ?? [])]
      .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
      .map((chapter) => ({
        id: chapter.id,
        name: chapter.name,
        position: chapter.position ?? 0,
        topics: [...(topicsByChapter.get(chapter.id) ?? [])]
          .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
          .map((topic) => ({
            id: topic.id,
            name: topic.name,
            subtopics: Array.isArray(topic.subtopics) ? topic.subtopics : [],
            weightage: topic.weightage ?? null,
            importance: topic.importance ?? null,
            difficulty: topic.difficulty ?? null,
            is_uncertain: Boolean(topic.is_uncertain),
            is_selected: topic.is_selected !== false,
            position: topic.position ?? 0,
          })),
      })),
  }));

  return { data: tree, error: null };
}

/**
 * All syllabuses for the list page, with subject/chapter/topic counts.
 * status: "draft" | "approved" | "all"
 */
export async function loadSyllabusList(supabase, userId, status = "all") {
  let query = supabase
    .from("syllabuses")
    .select(SYLLABUS_LIST_COLUMNS)
    .eq("user_id", userId)
    .order("updated_at", { ascending: false });
  if (status === "draft" || status === "approved") query = query.eq("status", status);

  const [syllabusesRes, subjectsRes, chaptersRes, topicsRes] = await Promise.all([
    query,
    supabase.from("syllabus_subjects").select("id, syllabus_id").eq("user_id", userId),
    supabase.from("syllabus_chapters").select("id, syllabus_subject_id").eq("user_id", userId),
    supabase.from("syllabus_topics").select("id, syllabus_chapter_id").eq("user_id", userId),
  ]);

  const error = toLoadError(
    syllabusesRes.error || subjectsRes.error || chaptersRes.error || topicsRes.error,
  );
  if (error) return { data: null, error };

  const subjectToSyllabus = new Map();
  const subjectCounts = new Map();
  for (const subject of subjectsRes.data ?? []) {
    subjectToSyllabus.set(subject.id, subject.syllabus_id);
    subjectCounts.set(subject.syllabus_id, (subjectCounts.get(subject.syllabus_id) ?? 0) + 1);
  }

  const chapterToSyllabus = new Map();
  const chapterCounts = new Map();
  for (const chapter of chaptersRes.data ?? []) {
    const syllabusId = subjectToSyllabus.get(chapter.syllabus_subject_id);
    if (!syllabusId) continue;
    chapterToSyllabus.set(chapter.id, syllabusId);
    chapterCounts.set(syllabusId, (chapterCounts.get(syllabusId) ?? 0) + 1);
  }

  const topicCounts = new Map();
  for (const topic of topicsRes.data ?? []) {
    const syllabusId = chapterToSyllabus.get(topic.syllabus_chapter_id);
    if (!syllabusId) continue;
    topicCounts.set(syllabusId, (topicCounts.get(syllabusId) ?? 0) + 1);
  }

  const list = (syllabusesRes.data ?? []).map((row) => ({
    ...row,
    subjectCount: subjectCounts.get(row.id) ?? 0,
    chapterCount: chapterCounts.get(row.id) ?? 0,
    topicCount: topicCounts.get(row.id) ?? 0,
  }));

  return { data: list, error: null };
}

/** One syllabus with its tree and the user's goals (for the review screen). */
export async function loadSyllabusReview(supabase, userId, syllabusId) {
  const syllabusRes = await supabase
    .from("syllabuses")
    .select(SYLLABUS_DETAIL_COLUMNS)
    .eq("id", syllabusId)
    .eq("user_id", userId)
    .maybeSingle();

  if (syllabusRes.error) return { data: null, error: toLoadError(syllabusRes.error) };
  if (!syllabusRes.data) return { data: null, error: null };

  const [treeRes, goalsRes] = await Promise.all([
    loadSyllabusTree(supabase, userId, syllabusId),
    supabase
      .from("academic_goals")
      .select("id, title, status, deadline, syllabus_id")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
  ]);

  const error = toLoadError(treeRes.error || goalsRes.error);
  if (error) return { data: null, error };

  return {
    data: {
      syllabus: syllabusRes.data,
      tree: treeRes.data ?? [],
      goals: goalsRes.data ?? [],
    },
    error: null,
  };
}
