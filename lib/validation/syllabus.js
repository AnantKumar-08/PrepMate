import { z } from "zod";
import { nullableUuid, optionalText, uuid } from "@/lib/validation/common";

/**
 * Validation and normalization for the syllabus pipeline.
 * The same file is used for AI output (analysis schema) and for the student's
 * saved checklist (save schema), so bad data is rejected on both sides.
 */

export const SYLLABUS_LIMITS = {
  subjects: 40,
  chaptersPerSubject: 60,
  topicsPerChapter: 200,
  subtopicsPerTopic: 40,
  totalTopics: 1500,
  name: 200,
};

export const SYLLABUS_STATUS_LABELS = {
  draft: "Draft",
  approved: "Approved",
  archived: "Archived",
};

// ---------------------------------------------------------------------------
// Small normalizers
// ---------------------------------------------------------------------------

export function cleanText(value, max = SYLLABUS_LIMITS.name) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/\s+/g, " ").trim().slice(0, max);
}

export function dedupeNames(list) {
  const seen = new Set();
  const out = [];
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== "string" && typeof raw !== "number") continue;
    const name = cleanText(raw);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function cleanOptionalText(value, max) {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const text = cleanText(value, max);
  return text ? text : null;
}

function cleanStringList(value, maxItems, maxLength) {
  if (typeof value === "string") {
    const single = cleanText(value, maxLength);
    return single ? [single] : [];
  }
  if (!Array.isArray(value)) return [];
  return dedupeNames(value.map((item) => cleanText(item, maxLength))).slice(0, maxItems);
}

/** Accept 1-5 from a number or a numeric string. Anything else becomes null. */
function normalizeLevel(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = typeof value === "number" ? value : Number.parseFloat(String(value));
  if (!Number.isFinite(number)) return null;
  const rounded = Math.round(number);
  if (rounded < 1 || rounded > 5) return null;
  return rounded;
}

/** Accept 0-1 (or 0-100 percentages) and clamp to 0-1 with 3 decimals. */
function normalizeConfidence(value) {
  if (value === null || value === undefined || value === "") return null;
  let number = typeof value === "number" ? value : Number.parseFloat(String(value));
  if (!Number.isFinite(number)) return null;
  if (number > 1 && number <= 100) number /= 100;
  return Math.min(1, Math.max(0, Math.round(number * 1000) / 1000));
}

function normalizeBoolean(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

// ---------------------------------------------------------------------------
// AI output schema (validated before anything is saved)
// ---------------------------------------------------------------------------

const aiTopicSchema = z.object({
  name: z
    .string({ error: "A topic name is missing." })
    .trim()
    .min(1, "A topic name is empty.")
    .max(SYLLABUS_LIMITS.name, "A topic name is too long."),
  subtopics: z
    .unknown()
    .optional()
    .transform((value) => cleanStringList(value, SYLLABUS_LIMITS.subtopicsPerTopic, SYLLABUS_LIMITS.name)),
  weightage: z
    .unknown()
    .optional()
    .transform((value) => cleanOptionalText(value, 80)),
  importance: z.unknown().optional().transform(normalizeLevel),
  difficulty: z.unknown().optional().transform(normalizeLevel),
  uncertain: z.unknown().optional().transform(normalizeBoolean),
});

const aiChapterSchema = z.object({
  name: z
    .string({ error: "A chapter name is missing." })
    .trim()
    .min(1, "A chapter name is empty.")
    .max(SYLLABUS_LIMITS.name, "A chapter name is too long."),
  topics: z
    .array(aiTopicSchema)
    .max(SYLLABUS_LIMITS.topicsPerChapter, "Too many topics in one chapter.")
    .optional()
    .default([]),
});

const aiSubjectSchema = z.object({
  name: z
    .string({ error: "A subject name is missing." })
    .trim()
    .min(1, "A subject name is empty.")
    .max(SYLLABUS_LIMITS.name, "A subject name is too long."),
  chapters: z
    .array(aiChapterSchema)
    .max(SYLLABUS_LIMITS.chaptersPerSubject, "Too many chapters in one subject.")
    .optional()
    .default([]),
});

export const syllabusAnalysisSchema = z.object({
  exam: z.unknown().optional().transform((value) => cleanOptionalText(value, 150)),
  extraction_confidence: z.unknown().optional().transform(normalizeConfidence),
  ambiguous_notes: z
    .unknown()
    .optional()
    .transform((value) => cleanStringList(value, 20, 300)),
  subjects: z
    .array(aiSubjectSchema)
    .max(SYLLABUS_LIMITS.subjects, "Too many subjects.")
    .optional()
    .default([]),
});

/**
 * Remove exact duplicates, tidy spacing and collect notes about anything
 * removed or repeated. The original order and hierarchy are kept.
 */
export function normalizeSyllabusAnalysis(data) {
  const subjectSeen = new Set();
  const notes = [...(data.ambiguous_notes ?? [])];
  const subjects = [];

  for (const rawSubject of data.subjects ?? []) {
    const subjectName = cleanText(rawSubject.name);
    if (!subjectName) continue;
    const subjectKey = subjectName.toLowerCase();
    if (subjectSeen.has(subjectKey)) {
      notes.push(`Duplicate subject removed: "${subjectName}".`);
      continue;
    }
    subjectSeen.add(subjectKey);

    const chapterSeen = new Set();
    const chapters = [];
    for (const rawChapter of rawSubject.chapters ?? []) {
      const chapterName = cleanText(rawChapter.name);
      if (!chapterName) continue;
      const chapterKey = chapterName.toLowerCase();
      if (chapterSeen.has(chapterKey)) {
        notes.push(`Duplicate chapter removed in ${subjectName}: "${chapterName}".`);
        continue;
      }
      chapterSeen.add(chapterKey);

      const topicSeen = new Set();
      const topics = [];
      for (const rawTopic of rawChapter.topics ?? []) {
        const topicName = cleanText(rawTopic.name);
        if (!topicName) continue;
        const topicKey = topicName.toLowerCase();
        if (topicSeen.has(topicKey)) {
          notes.push(`Duplicate topic removed in ${subjectName} / ${chapterName}: "${topicName}".`);
          continue;
        }
        topicSeen.add(topicKey);
        topics.push({
          name: topicName,
          subtopics: cleanStringList(rawTopic.subtopics, SYLLABUS_LIMITS.subtopicsPerTopic, SYLLABUS_LIMITS.name),
          weightage: cleanOptionalText(rawTopic.weightage, 80),
          importance: normalizeLevel(rawTopic.importance),
          difficulty: normalizeLevel(rawTopic.difficulty),
          uncertain: Boolean(rawTopic.uncertain),
        });
      }

      if (topics.length > 0) chapters.push({ name: chapterName, topics });
    }

    if (chapters.length > 0) subjects.push({ name: subjectName, chapters });
  }

  return {
    exam: cleanOptionalText(data.exam, 150),
    extraction_confidence: normalizeConfidence(data.extraction_confidence),
    ambiguous_notes: dedupeNames(notes).slice(0, 30),
    subjects,
  };
}

export function countAnalysisTopics(analysis) {
  let chapters = 0;
  let topics = 0;
  let subtopics = 0;
  let uncertain = 0;
  for (const subject of analysis?.subjects ?? []) {
    for (const chapter of subject.chapters ?? []) {
      chapters += 1;
      for (const topic of chapter.topics ?? []) {
        topics += 1;
        subtopics += topic.subtopics?.length ?? 0;
        if (topic.uncertain) uncertain += 1;
      }
    }
  }
  return { subjects: analysis?.subjects?.length ?? 0, chapters, topics, subtopics, uncertain };
}

// ---------------------------------------------------------------------------
// Save schema (the reviewed checklist)
// ---------------------------------------------------------------------------

const saveTopicSchema = z.object({
  id: nullableUuid("Topic reference is not valid."),
  name: z
    .string({ error: "Enter a topic name." })
    .trim()
    .min(1, "Enter a topic name.")
    .max(SYLLABUS_LIMITS.name, "Use 200 characters or fewer."),
  subtopics: z
    .array(z.string().trim().min(1, "Remove empty subtopics.").max(SYLLABUS_LIMITS.name))
    .max(SYLLABUS_LIMITS.subtopicsPerTopic, "Use 40 subtopics or fewer.")
    .optional()
    .default([])
    .transform((list) => dedupeNames(list)),
  weightage: z
    .union([z.string().trim().max(80, "Use 80 characters or fewer."), z.null()])
    .optional()
    .transform((value) => {
      const text = cleanText(value ?? "", 80);
      return text ? text : null;
    }),
  importance: z
    .number({ error: "Use a whole number from 1 to 5." })
    .int("Use a whole number from 1 to 5.")
    .min(1, "Use 1 to 5.")
    .max(5, "Use 1 to 5.")
    .nullable()
    .optional()
    .default(null),
  difficulty: z
    .number({ error: "Use a whole number from 1 to 5." })
    .int("Use a whole number from 1 to 5.")
    .min(1, "Use 1 to 5.")
    .max(5, "Use 1 to 5.")
    .nullable()
    .optional()
    .default(null),
  uncertain: z.boolean().optional().default(false),
  selected: z.boolean().optional().default(true),
});

const saveChapterSchema = z.object({
  id: nullableUuid("Chapter reference is not valid."),
  name: z
    .string({ error: "Enter a chapter name." })
    .trim()
    .min(1, "Enter a chapter name.")
    .max(SYLLABUS_LIMITS.name, "Use 200 characters or fewer."),
  topics: z
    .array(saveTopicSchema)
    .max(SYLLABUS_LIMITS.topicsPerChapter, "Use 200 topics per chapter or fewer.")
    .optional()
    .default([]),
});

const saveSubjectSchema = z.object({
  id: nullableUuid("Subject reference is not valid."),
  name: z
    .string({ error: "Enter a subject name." })
    .trim()
    .min(1, "Enter a subject name.")
    .max(SYLLABUS_LIMITS.name, "Use 200 characters or fewer."),
  chapters: z
    .array(saveChapterSchema)
    .max(SYLLABUS_LIMITS.chaptersPerSubject, "Use 60 chapters per subject or fewer.")
    .optional()
    .default([]),
});

function refineSaveTree(data, ctx) {
  const subjectSeen = new Set();
  let totalTopics = 0;
  let selectedTopics = 0;

  data.subjects.forEach((subject, si) => {
    const subjectKey = subject.name.toLowerCase();
    if (subjectSeen.has(subjectKey)) {
      ctx.addIssue({
        code: "custom",
        path: ["subjects", si, "name"],
        message: `Two subjects are named "${subject.name}". Rename or remove one.`,
      });
    }
    subjectSeen.add(subjectKey);

    const chapterSeen = new Set();
    subject.chapters.forEach((chapter, ci) => {
      const chapterKey = chapter.name.toLowerCase();
      if (chapterSeen.has(chapterKey)) {
        ctx.addIssue({
          code: "custom",
          path: ["subjects", si, "chapters", ci, "name"],
          message: `Two chapters in "${subject.name}" are named "${chapter.name}". Rename or remove one.`,
        });
      }
      chapterSeen.add(chapterKey);

      const topicSeen = new Set();
      chapter.topics.forEach((topic, ti) => {
        totalTopics += 1;
        if (topic.selected) selectedTopics += 1;
        const topicKey = topic.name.toLowerCase();
        if (topicSeen.has(topicKey)) {
          ctx.addIssue({
            code: "custom",
            path: ["subjects", si, "chapters", ci, "topics", ti, "name"],
            message: `Two topics in "${chapter.name}" are named "${topic.name}". Rename or remove one.`,
          });
        }
        topicSeen.add(topicKey);
      });
    });
  });

  if (totalTopics === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["subjects"],
      message: "Add at least one topic before you save.",
    });
  } else if (selectedTopics === 0) {
    ctx.addIssue({
      code: "custom",
      path: ["subjects"],
      message: "Select at least one topic to save the syllabus.",
    });
  }

  if (totalTopics > SYLLABUS_LIMITS.totalTopics) {
    ctx.addIssue({
      code: "custom",
      path: ["subjects"],
      message: `A checklist can have up to ${SYLLABUS_LIMITS.totalTopics} topics.`,
    });
  }
}

export const syllabusSaveSchema = z
  .object({
    id: uuid("Syllabus not found."),
    title: z
      .string({ error: "Enter a syllabus title." })
      .trim()
      .min(2, "Enter a title of at least 2 characters.")
      .max(150, "Use 150 characters or fewer."),
    exam_name: optionalText(150, "Use 150 characters or fewer."),
    goal_id: nullableUuid("Goal not found."),
    subjects: z
      .array(saveSubjectSchema)
      .max(SYLLABUS_LIMITS.subjects, "Use 40 subjects or fewer."),
  })
  .superRefine(refineSaveTree);

export const syllabusIdSchema = z.object({ id: uuid("Syllabus not found.") });

export const blankSyllabusSchema = z.object({
  title: z
    .string({ error: "Enter a list title." })
    .trim()
    .min(2, "Enter a title of at least 2 characters.")
    .max(150, "Use 150 characters or fewer."),
});

export const extractSyllabusSchema = z.object({
  id: uuid("Syllabus not found."),
  consent: z
    .boolean({ error: "Confirm that PrepTrack may send the extracted text for AI analysis." })
    .refine((value) => value === true, {
      message: "Confirm that PrepTrack may send the extracted text for AI analysis.",
    }),
});
