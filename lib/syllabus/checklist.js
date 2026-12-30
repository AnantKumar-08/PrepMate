/**
 * Pure checklist helpers for the syllabus review screen.
 * Used by the client component and by tests. No database or AI access here.
 */

let keyCounter = 0;

export function newChecklistKey(prefix = "node") {
  keyCounter += 1;
  return `${prefix}-${keyCounter.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function dedupeStrings(list) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== "string" && typeof raw !== "number") continue;
    const value = String(raw).replace(/\s+/g, " ").trim();
    if (!value) continue;
    const key = value.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(value);
  }
  return out;
}

/** Server tree rows -> client tree rows with stable React keys. */
export function toClientTree(serverTree) {
  return (serverTree ?? []).map((subject) => ({
    key: subject.id,
    id: subject.id,
    name: subject.name,
    chapters: (subject.chapters ?? []).map((chapter) => ({
      key: chapter.id,
      id: chapter.id,
      name: chapter.name,
      topics: (chapter.topics ?? []).map((topic) => ({
        key: topic.id,
        id: topic.id,
        name: topic.name,
        subtopics: Array.isArray(topic.subtopics) ? topic.subtopics : [],
        weightage: topic.weightage ?? "",
        importance: topic.importance ?? null,
        difficulty: topic.difficulty ?? null,
        uncertain: Boolean(topic.is_uncertain ?? topic.uncertain),
        selected: topic.is_selected ?? topic.selected ?? true,
      })),
    })),
  }));
}

/** Client tree -> payload for the saveSyllabus server action. */
export function toSavePayload(tree) {
  return (tree ?? []).map((subject) => ({
    id: subject.id || null,
    name: String(subject.name ?? "").trim(),
    chapters: (subject.chapters ?? []).map((chapter) => ({
      id: chapter.id || null,
      name: String(chapter.name ?? "").trim(),
      topics: (chapter.topics ?? []).map((topic) => ({
        id: topic.id || null,
        name: String(topic.name ?? "").trim(),
        subtopics: dedupeStrings(topic.subtopics ?? []).slice(0, 40),
        weightage: topic.weightage ? String(topic.weightage).trim() : null,
        importance: topic.importance ?? null,
        difficulty: topic.difficulty ?? null,
        uncertain: Boolean(topic.uncertain),
        selected: Boolean(topic.selected),
      })),
    })),
  }));
}

export function countChapterTopics(chapter) {
  const topics = chapter?.topics ?? [];
  let selected = 0;
  for (const topic of topics) if (topic.selected) selected += 1;
  return { total: topics.length, selected };
}

export function countSubjectTopics(subject) {
  let total = 0;
  let selected = 0;
  for (const chapter of subject?.chapters ?? []) {
    for (const topic of chapter.topics ?? []) {
      total += 1;
      if (topic.selected) selected += 1;
    }
  }
  return { total, selected };
}

export function checklistStats(tree) {
  let subjects = 0;
  let chapters = 0;
  let total = 0;
  let selected = 0;
  let uncertain = 0;
  for (const subject of tree ?? []) {
    subjects += 1;
    for (const chapter of subject.chapters ?? []) {
      chapters += 1;
      for (const topic of chapter.topics ?? []) {
        total += 1;
        if (topic.selected) selected += 1;
        if (topic.uncertain) uncertain += 1;
      }
    }
  }
  return {
    subjects,
    chapters,
    total,
    selected,
    uncertain,
    percentage: total > 0 ? Math.round((selected / total) * 100) : 0,
  };
}

// ---------------------------------------------------------------------------
// Selection changes (immutable updates)
// ---------------------------------------------------------------------------

function mapTopicsInChapter(chapter, fn) {
  return { ...chapter, topics: (chapter.topics ?? []).map(fn) };
}

function mapSubjectChapters(subject, fn) {
  return { ...subject, chapters: (subject.chapters ?? []).map(fn) };
}

export function setTopicSelected(tree, subjectKey, chapterKey, topicKey, selected) {
  return (tree ?? []).map((subject) =>
    subject.key !== subjectKey
      ? subject
      : mapSubjectChapters(subject, (chapter) =>
          chapter.key !== chapterKey
            ? chapter
            : mapTopicsInChapter(chapter, (topic) =>
                topic.key === topicKey ? { ...topic, selected: Boolean(selected) } : topic,
              ),
        ),
  );
}

export function setChapterSelected(tree, subjectKey, chapterKey, selected) {
  return (tree ?? []).map((subject) =>
    subject.key !== subjectKey
      ? subject
      : mapSubjectChapters(subject, (chapter) =>
          chapter.key !== chapterKey
            ? chapter
            : mapTopicsInChapter(chapter, (topic) => ({ ...topic, selected: Boolean(selected) })),
        ),
  );
}

export function setSubjectSelected(tree, subjectKey, selected) {
  return (tree ?? []).map((subject) =>
    subject.key !== subjectKey
      ? subject
      : mapSubjectChapters(subject, (chapter) =>
          mapTopicsInChapter(chapter, (topic) => ({ ...topic, selected: Boolean(selected) })),
        ),
  );
}

/**
 * Select or deselect topics. When topicKeys is a Set, only those topics
 * change (used while a search filter is active). Otherwise all topics change.
 */
export function setTopicsSelected(tree, selected, topicKeys = null) {
  return (tree ?? []).map((subject) =>
    mapSubjectChapters(subject, (chapter) =>
      mapTopicsInChapter(chapter, (topic) =>
        topicKeys === null || topicKeys.has(topic.key)
          ? { ...topic, selected: Boolean(selected) }
          : topic,
      ),
    ),
  );
}

// ---------------------------------------------------------------------------
// Search filter (view only; the full tree is still saved)
// ---------------------------------------------------------------------------

export function filterChecklist(tree, query) {
  const q = String(query ?? "").trim().toLowerCase();
  if (!q) return tree ?? [];

  const out = [];
  for (const subject of tree ?? []) {
    const subjectMatch = subject.name.toLowerCase().includes(q);
    const chapters = [];
    for (const chapter of subject.chapters ?? []) {
      const chapterMatch = chapter.name.toLowerCase().includes(q);
      const topics =
        subjectMatch || chapterMatch
          ? chapter.topics ?? []
          : (chapter.topics ?? []).filter(
              (topic) =>
                topic.name.toLowerCase().includes(q) ||
                (topic.subtopics ?? []).some((sub) => sub.toLowerCase().includes(q)),
            );
      if (topics.length > 0 || chapterMatch || subjectMatch) {
        chapters.push({ ...chapter, topics });
      }
    }
    if (chapters.length > 0 || subjectMatch) out.push({ ...subject, chapters });
  }
  return out;
}

/** Topic keys that are visible in a filtered tree. */
export function collectTopicKeys(tree) {
  const keys = new Set();
  for (const subject of tree ?? []) {
    for (const chapter of subject.chapters ?? []) {
      for (const topic of chapter.topics ?? []) keys.add(topic.key);
    }
  }
  return keys;
}

// ---------------------------------------------------------------------------
// Reorder
// ---------------------------------------------------------------------------

export function moveItem(list, index, direction) {
  const source = Array.isArray(list) ? list : [];
  const target = index + direction;
  if (index < 0 || index >= source.length || target < 0 || target >= source.length) {
    return source;
  }
  const next = source.slice();
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

// ---------------------------------------------------------------------------
// Client-side checks before calling the server action
// ---------------------------------------------------------------------------

export function validateChecklistTree(tree) {
  const subjectSeen = new Set();
  for (const subject of tree) {
    const name = String(subject.name ?? "").trim();
    if (!name) return "Every subject needs a name.";
    const subjectKey = name.toLowerCase();
    if (subjectSeen.has(subjectKey)) {
      return `Two subjects are named "${name}". Rename or remove one.`;
    }
    subjectSeen.add(subjectKey);

    const chapterSeen = new Set();
    for (const chapter of subject.chapters ?? []) {
      const chapterName = String(chapter.name ?? "").trim();
      if (!chapterName) return `Every chapter in "${name}" needs a name.`;
      const chapterKey = chapterName.toLowerCase();
      if (chapterSeen.has(chapterKey)) {
        return `Two chapters in "${name}" are named "${chapterName}". Rename or remove one.`;
      }
      chapterSeen.add(chapterKey);

      const topicSeen = new Set();
      for (const topic of chapter.topics ?? []) {
        const topicName = String(topic.name ?? "").trim();
        if (!topicName) return `Every topic in "${chapterName}" needs a name.`;
        const topicKey = topicName.toLowerCase();
        if (topicSeen.has(topicKey)) {
          return `Two topics in "${chapterName}" are named "${topicName}". Rename or remove one.`;
        }
        topicSeen.add(topicKey);
      }
    }
  }

  const stats = checklistStats(tree);
  if (stats.total === 0) return "Add at least one topic before you save.";
  if (stats.selected === 0) return "Select at least one topic to save the syllabus.";
  return null;
}
