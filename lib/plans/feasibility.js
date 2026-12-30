import { addDays, getISODay } from "date-fns";
import { formatDisplayDate, parseDateOnly, toDateString } from "@/lib/goals/duration";
import { formatMinutes } from "@/lib/planner/constants";

/**
 * Study-plan feasibility check (pure, shared by client and server).
 *
 * The check runs BEFORE the AI is called. It compares an estimate of the
 * study time the included topics need with the effective study time the
 * student has between the start date and the target deadline. Nothing here
 * talks to the database or the AI provider.
 *
 * Estimates (all are estimates, not guarantees):
 * - Topic minutes come from the topic's estimated_hours when set, or from
 *   its difficulty: 1 = 45 min, 2 = 75 min, 3 = 120 min, 4 = 180 min,
 *   5 = 240 min (unknown = 120 min). The preparation level adjusts the
 *   difficulty estimate: beginner x1.2, intermediate x1.0, advanced x0.85.
 * - Revision sessions add 25% when enabled.
 * - Buffer time adds 15% / 10% / 5% for light / balanced / intensive.
 * - Mock tests add 90 min per mock: about one mock for every 5 planned
 *   study days (at least one when the plan has 2 or more study days).
 * - Daily planning capacity is daily hours x 75% / 90% / 100% for light /
 *   balanced / intensive. The rest of the day is kept for breaks and delays.
 *
 * No topic is ever dropped silently. If the time does not fit, every
 * included topic is still counted and the student must change the inputs.
 */

export const MAX_PLAN_STUDY_DAYS = 45;
export const MAX_PLAN_TOPICS = 80;
export const HOLIDAY_LIMIT = 60;
export const MOCK_MINUTES = 90;
export const REVISION_RATE = 0.25;
export const MIN_MOCK_STUDY_DAYS = 2;
export const MOCK_EVERY_STUDY_DAYS = 5;
export const SEARCH_CALENDAR_DAYS = 730;

export const INTENSITY_OPTIONS = [
  {
    value: "light",
    label: "Light",
    capacityFactor: 0.75,
    bufferRate: 0.15,
    description: "Uses about 75% of your daily hours for study, with smaller sessions and more breaks.",
  },
  {
    value: "balanced",
    label: "Balanced",
    capacityFactor: 0.9,
    bufferRate: 0.1,
    description: "Uses about 90% of your daily hours for study and keeps a small buffer.",
  },
  {
    value: "intensive",
    label: "Intensive",
    capacityFactor: 1,
    bufferRate: 0.05,
    description: "Uses your full daily hours for study with few breaks. Choose this only if you can keep the pace.",
  },
];

export const INTENSITY_VALUES = INTENSITY_OPTIONS.map((option) => option.value);
export const INTENSITY_LABELS = Object.fromEntries(
  INTENSITY_OPTIONS.map((option) => [option.value, option.label]),
);

export const PREPARATION_LEVEL_VALUES = ["beginner", "intermediate", "advanced"];
export const PREPARATION_LEVEL_LABELS = {
  beginner: "Beginner",
  intermediate: "Intermediate",
  advanced: "Advanced",
};
export const PREPARATION_LEVEL_FACTORS = {
  beginner: 1.2,
  intermediate: 1.0,
  advanced: 0.85,
};

const DIFFICULTY_MINUTES = { 1: 45, 2: 75, 3: 120, 4: 180, 5: 240 };
const DEFAULT_TOPIC_MINUTES = 120;

export function getIntensity(value) {
  return INTENSITY_OPTIONS.find((option) => option.value === value) ?? INTENSITY_OPTIONS[1];
}

/** Keep ISO weekday numbers (1 = Monday ... 7 = Sunday), sorted and unique. */
export function normalizeWeekdays(studyDays) {
  const list = Array.isArray(studyDays) ? studyDays : [];
  return [
    ...new Set(
      list
        .map(Number)
        .filter((n) => Number.isInteger(n) && n >= 1 && n <= 7),
    ),
  ].sort((a, b) => a - b);
}

/** Keep only real calendar dates, unique and sorted. */
export function uniqueDates(dates) {
  const list = Array.isArray(dates) ? dates : [];
  return [...new Set(list.filter((value) => parseDateOnly(value) !== null))].sort();
}

/** Estimated study minutes for one topic. */
export function estimateTopicMinutes(topic, level = "intermediate") {
  const explicit = Number(topic?.estimated_hours);
  if (Number.isFinite(explicit) && explicit > 0) return Math.round(explicit * 60);
  const rawDifficulty = Number(topic?.difficulty);
  const difficulty = Number.isFinite(rawDifficulty)
    ? Math.min(5, Math.max(1, Math.round(rawDifficulty)))
    : 3;
  const base = DIFFICULTY_MINUTES[difficulty] ?? DEFAULT_TOPIC_MINUTES;
  const factor = PREPARATION_LEVEL_FACTORS[level] ?? 1;
  return Math.round(base * factor);
}

/** All study dates (inclusive) that fall on a picked weekday and not on a holiday. */
export function studyDatesBetween({ startDate, endDate, studyDays, holidays }) {
  const start = parseDateOnly(startDate);
  const end = parseDateOnly(endDate);
  if (!start || !end || end < start) return [];
  const weekdaySet = new Set(normalizeWeekdays(studyDays));
  const holidaySet = new Set(uniqueDates(holidays));
  const out = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 3700) {
    const key = toDateString(cursor);
    if (weekdaySet.has(getISODay(cursor)) && !holidaySet.has(key)) out.push(key);
    cursor = addDays(cursor, 1);
    guard += 1;
  }
  return out;
}

/** First date (counting study days from startDate) on which neededDays study days fit. */
export function findDeadlineForStudyDays({ startDate, studyDays, holidays, neededDays }) {
  const start = parseDateOnly(startDate);
  if (!start || !Number.isFinite(neededDays) || neededDays < 1) return null;
  const weekdaySet = new Set(normalizeWeekdays(studyDays));
  const holidaySet = new Set(uniqueDates(holidays));
  let cursor = start;
  let count = 0;
  for (let i = 0; i < 3700; i += 1) {
    const key = toDateString(cursor);
    if (weekdaySet.has(getISODay(cursor)) && !holidaySet.has(key)) {
      count += 1;
      if (count >= neededDays) return key;
    }
    cursor = addDays(cursor, 1);
  }
  return null;
}

function roundHours(minutes) {
  return Math.round(((Number(minutes) || 0) / 60) * 10) / 10;
}

function dayWord(count) {
  return count === 1 ? "study day" : "study days";
}

function buildCore({
  includedTopics,
  startDate,
  targetDate,
  dailyHours,
  studyDays,
  holidays,
  level,
  intensity,
  includeRevision,
  includeMock,
}) {
  const start = parseDateOnly(startDate);
  const target = targetDate ? parseDateOnly(targetDate) : null;
  const intensityInfo = getIntensity(intensity);
  const weekdays = normalizeWeekdays(studyDays);
  const cleanHolidays = uniqueDates(holidays);
  const hours = Number(dailyHours);
  const dailyMinutes = Number.isFinite(hours) && hours > 0 ? Math.round(hours * 60) : 0;
  const capacityMinutes = Math.max(0, Math.round(dailyMinutes * intensityInfo.capacityFactor));

  const topicMinutes = includedTopics.reduce(
    (sum, topic) => sum + estimateTopicMinutes(topic, level),
    0,
  );
  const revisionMinutes = includeRevision ? Math.round(topicMinutes * REVISION_RATE) : 0;
  const bufferMinutes = Math.round((topicMinutes + revisionMinutes) * intensityInfo.bufferRate);
  const subtotal = topicMinutes + revisionMinutes + bufferMinutes;

  let mockCount = 0;
  let requiredMinutes = subtotal;
  let requiredStudyDays = capacityMinutes > 0 ? Math.max(1, Math.ceil(subtotal / capacityMinutes)) : 0;
  if (capacityMinutes > 0) {
    for (let i = 0; i < 6; i += 1) {
      const days = Math.max(1, Math.ceil((subtotal + mockCount * MOCK_MINUTES) / capacityMinutes));
      const nextMock =
        includeMock && days >= MIN_MOCK_STUDY_DAYS
          ? Math.max(1, Math.floor(days / MOCK_EVERY_STUDY_DAYS))
          : 0;
      requiredMinutes = subtotal + nextMock * MOCK_MINUTES;
      requiredStudyDays = Math.max(1, Math.ceil(requiredMinutes / capacityMinutes));
      if (nextMock === mockCount) break;
      mockCount = nextMock;
    }
  }
  const mockMinutes = mockCount * MOCK_MINUTES;

  let availableDates = [];
  let horizonDates = [];
  if (start && target && target >= start) {
    availableDates = studyDatesBetween({
      startDate,
      endDate: targetDate,
      studyDays: weekdays,
      holidays: cleanHolidays,
    });
  }
  if (start && !target) {
    horizonDates = studyDatesBetween({
      startDate,
      endDate: toDateString(addDays(start, SEARCH_CALENDAR_DAYS)),
      studyDays: weekdays,
      holidays: cleanHolidays,
    });
  }

  const hasTarget = Boolean(target);
  const availableStudyDays = hasTarget ? availableDates.length : null;
  const availableMinutes = hasTarget ? availableDates.length * capacityMinutes : null;
  const feasible = hasTarget
    ? capacityMinutes > 0 && availableDates.length > 0 && availableMinutes >= requiredMinutes
    : capacityMinutes > 0 && horizonDates[requiredStudyDays - 1] !== undefined;
  const plannedStudyDates = hasTarget
    ? feasible
      ? availableDates.slice(0, requiredStudyDays)
      : []
    : feasible
      ? horizonDates.slice(0, requiredStudyDays)
      : [];
  const plannedEndDate = plannedStudyDates.length > 0 ? plannedStudyDates[plannedStudyDates.length - 1] : null;
  const freeStudyDays = hasTarget && feasible ? availableDates.length - requiredStudyDays : null;

  return {
    weekdays,
    cleanHolidays,
    start,
    target,
    hasTarget,
    dailyMinutes,
    capacityMinutes,
    topicMinutes,
    revisionMinutes,
    bufferMinutes,
    mockMinutes,
    requiredMinutes,
    requiredStudyDays,
    availableStudyDays,
    availableMinutes,
    horizonStudyDays: horizonDates.length,
    feasible,
    plannedStudyDates,
    plannedEndDate,
    freeStudyDays,
  };
}

function tooManyTopicsReason(count) {
  return `This plan has ${count} topics. One AI proposal can cover up to ${MAX_PLAN_TOPICS} topics. Exclude some topics or split the goal into smaller goals.`;
}

function tooLargeReason(days) {
  return `This plan needs about ${days} study days. One AI proposal can cover up to ${MAX_PLAN_STUDY_DAYS} study days. Increase daily study hours, exclude some topics or split the goal into smaller goals.`;
}

function classify({ core, start, target, includedCount, dailyHours, weekdays, today }) {
  const hours = Number(dailyHours);
  const todayDate = today ? parseDateOnly(today) : null;

  if (!start) return { status: "bad_dates", reasons: ["Pick a valid start date."] };
  if (todayDate && start < todayDate) {
    return { status: "bad_dates", reasons: ["Pick a start date of today or later."] };
  }
  if (todayDate && target && target < todayDate) {
    return {
      status: "past_deadline",
      reasons: ["The target deadline has passed. Pick a later target date."],
    };
  }
  if (target && target < start) {
    return { status: "bad_dates", reasons: ["The target deadline must be on or after the start date."] };
  }
  if (!Number.isFinite(hours) || hours < 0.5 || hours > 16) {
    return { status: "bad_input", reasons: ["Enter daily study hours between 0.5 and 16."] };
  }
  if (weekdays.length === 0) {
    return { status: "bad_input", reasons: ["Pick at least one study day each week."] };
  }
  if (includedCount === 0) {
    return { status: "no_topics", reasons: ["Include at least one topic in the plan."] };
  }
  if (target) {
    if (core.availableStudyDays === 0) {
      return {
        status: "no_study_days",
        reasons: [
          "There are no study days between the start date and the target deadline. Pick a later deadline, add study days or remove holidays.",
        ],
      };
    }
    if (!core.feasible) {
      const gap = Math.max(0, core.requiredMinutes - core.availableMinutes);
      return {
        status: "infeasible",
        reasons: [
          `You need about ${formatMinutes(core.requiredMinutes)} of study for ${includedCount} ${
            includedCount === 1 ? "topic" : "topics"
          }, but you have about ${formatMinutes(core.availableMinutes)} of effective study time in ${
            core.availableStudyDays
          } ${dayWord(core.availableStudyDays)}. The gap is about ${formatMinutes(gap)}.`,
          `No topic is dropped: all ${includedCount} included ${
            includedCount === 1 ? "topic is" : "topics are"
          } counted. Change the deadline, hours, topics or intensity.`,
        ],
      };
    }
  } else if (!core.feasible) {
    return core.horizonStudyDays === 0
      ? {
          status: "no_study_days",
          reasons: ["There are no study days in the next two years. Pick at least one study day each week."],
        }
      : { status: "too_large", reasons: [tooLargeReason(core.requiredStudyDays)] };
  }
  if (includedCount > MAX_PLAN_TOPICS) {
    return { status: "too_many_topics", reasons: [tooManyTopicsReason(includedCount)] };
  }
  if (core.requiredStudyDays > MAX_PLAN_STUDY_DAYS) {
    return { status: "too_large", reasons: [tooLargeReason(core.requiredStudyDays)] };
  }
  return { status: "ready", reasons: [] };
}

/**
 * Run the full feasibility check.
 *
 * Input:
 *   topics             all goal topics (id, name, difficulty, importance, estimated_hours)
 *   includedTopicIds   ids included in the plan (the excluded topics are left out on purpose)
 *   startDate          'yyyy-MM-dd'
 *   targetDate         'yyyy-MM-dd' or null (no fixed target)
 *   dailyHours         0.5 ... 16
 *   studyDays          ISO weekday numbers (1 = Monday ... 7 = Sunday)
 *   holidays           'yyyy-MM-dd' dates to skip
 *   level              beginner | intermediate | advanced
 *   intensity          light | balanced | intensive
 *   includeRevision    boolean
 *   includeMock        boolean
 *   today              'yyyy-MM-dd' (optional; used for past-date checks)
 *
 * Returns a plain object. `canGenerate` is true only when the AI proposal can
 * be generated. `plannedStudyDates` lists the study dates the proposal should
 * cover (first requiredStudyDays study days). Extra study days before the
 * target deadline stay free.
 */
export function computeFeasibility(input = {}) {
  const {
    topics = [],
    includedTopicIds = null,
    startDate = "",
    targetDate = null,
    dailyHours = 0,
    studyDays = [],
    holidays = [],
    level = "beginner",
    intensity = "balanced",
    includeRevision = true,
    includeMock = true,
    today = null,
  } = input;

  const topicList = Array.isArray(topics) ? topics : [];
  const includedSet = new Set(
    Array.isArray(includedTopicIds) ? includedTopicIds : topicList.map((topic) => topic.id),
  );
  const includedTopics = topicList.filter((topic) => includedSet.has(topic.id));
  const includedCount = includedTopics.length;
  const totalTopics = topicList.length;
  const excludedCount = Math.max(0, totalTopics - includedCount);

  const shared = {
    startDate,
    targetDate: targetDate || null,
    dailyHours,
    studyDays,
    holidays,
    level,
    intensity,
    includeRevision: Boolean(includeRevision),
    includeMock: Boolean(includeMock),
  };

  const core = buildCore({ ...shared, includedTopics });
  const classification = classify({
    core,
    start: core.start,
    target: core.target,
    includedCount,
    dailyHours,
    weekdays: core.weekdays,
    today,
  });
  const status = classification.status;
  const reasons = classification.reasons;
  const canGenerate = status === "ready";
  const intensityInfo = getIntensity(intensity);

  const notes = [];
  if (core.start && core.weekdays.length > 0 && core.capacityMinutes > 0) {
    notes.push(
      `Daily planning capacity is about ${formatMinutes(core.capacityMinutes)} of your ${formatMinutes(
        core.dailyMinutes,
      )} daily study time (${intensityInfo.label.toLowerCase()} schedule).`,
    );
  }
  if (status === "ready") {
    if (!core.target) {
      notes.push(
        `No target deadline is set. With your current time, the plan could finish around ${formatDisplayDate(
          core.plannedEndDate,
          "d MMM yyyy",
        )} (${core.requiredStudyDays} ${dayWord(core.requiredStudyDays)}).`,
      );
    } else if (core.freeStudyDays > 0) {
      notes.push(
        `The plan finishes around ${formatDisplayDate(
          core.plannedEndDate,
          "d MMM yyyy",
        )}. ${core.freeStudyDays} ${dayWord(core.freeStudyDays)} stay free before your target deadline for extra revision or rest.`,
      );
    }
  }
  notes.push("These are estimates, not guarantees of exam results.");

  const suggestions = { deadline: null, dailyHours: null, highImportance: null, intensive: null };

  const canSuggest = core.start && core.weekdays.length > 0 && core.capacityMinutes > 0 && includedCount > 0;

  if (canSuggest) {
    // 1. Extend the deadline: find the date on which the required study days fit.
    if (
      ["infeasible", "no_study_days", "past_deadline"].includes(status) &&
      core.requiredStudyDays <= MAX_PLAN_STUDY_DAYS
    ) {
      const todayDate = today ? parseDateOnly(today) : null;
      const effectiveStart =
        todayDate && core.start < todayDate ? today : startDate;
      const neededDate = findDeadlineForStudyDays({
        startDate: effectiveStart,
        studyDays: core.weekdays,
        holidays: core.cleanHolidays,
        neededDays: core.requiredStudyDays,
      });
      if (neededDate && (!targetDate || neededDate > targetDate)) {
        const candidateCore = buildCore({
          ...shared,
          targetDate: neededDate,
          includedTopics,
        });
        const candidateClass = classify({
          core: candidateCore,
          start: candidateCore.start,
          target: candidateCore.target,
          includedCount,
          dailyHours,
          weekdays: core.weekdays,
          today,
        });
        if (candidateClass.status === "ready") suggestions.deadline = neededDate;
      }
    }

    // 2. Increase daily study hours: smallest half-hour step above the current
    //    value that makes the plan fit within the deadline (or the day limit).
    const hoursBlockedByNoDays = Boolean(core.target) && core.availableStudyDays === 0;
    if (
      !hoursBlockedByNoDays &&
      ["infeasible", "too_large"].includes(status)
    ) {
      const neededDays = core.target
        ? Math.min(core.availableStudyDays, MAX_PLAN_STUDY_DAYS)
        : MAX_PLAN_STUDY_DAYS;
      if (neededDays > 0) {
        const perDayMinutes = core.requiredMinutes / neededDays;
        const rawHours =
          perDayMinutes / Math.max(0.01, intensityInfo.capacityFactor) / 60;
        let candidateHours = Math.ceil((rawHours - 0.0001) * 2) / 2;
        candidateHours = Math.max(0.5, Math.min(16, candidateHours));
        const currentHours = core.dailyMinutes / 60;
        if (candidateHours <= currentHours + 0.0001) {
          candidateHours = Math.min(16, Math.floor(currentHours * 2 + 0.0001) / 2 + 0.5);
        }
        let h = candidateHours;
        while (h <= 16.0001) {
          const candidateCore = buildCore({ ...shared, dailyHours: h, includedTopics });
          const candidateClass = classify({
            core: candidateCore,
            start: candidateCore.start,
            target: candidateCore.target,
            includedCount,
            dailyHours: h,
            weekdays: core.weekdays,
            today,
          });
          if (candidateClass.status === "ready") {
            if (h > currentHours + 0.0001) suggestions.dailyHours = Math.round(h * 10) / 10;
            break;
          }
          h = Math.round((h + 0.5) * 2) / 2;
        }
      }
    }

    // 3. Prioritize high-importance topics (importance 4 or 5).
    const highImportanceTopics = includedTopics.filter((topic) => Number(topic.importance) >= 4);
    if (highImportanceTopics.length > 0 && highImportanceTopics.length < includedCount) {
      const candidateCore = buildCore({ ...shared, includedTopics: highImportanceTopics });
      const candidateClass = classify({
        core: candidateCore,
        start: candidateCore.start,
        target: candidateCore.target,
        includedCount: highImportanceTopics.length,
        dailyHours,
        weekdays: core.weekdays,
        today,
      });
      suggestions.highImportance = {
        topicIds: highImportanceTopics.map((topic) => topic.id),
        count: highImportanceTopics.length,
        excludedCount: includedCount - highImportanceTopics.length,
        fits: candidateClass.status === "ready",
        requiredMinutes: candidateCore.requiredMinutes,
        status: candidateClass.status,
      };
    }

    // 4. More intensive schedule.
    if (intensityInfo.value !== "intensive") {
      const candidateCore = buildCore({ ...shared, intensity: "intensive", includedTopics });
      const candidateClass = classify({
        core: candidateCore,
        start: candidateCore.start,
        target: candidateCore.target,
        includedCount,
        dailyHours,
        weekdays: core.weekdays,
        today,
      });
      suggestions.intensive = {
        fits: candidateClass.status === "ready",
        status: candidateClass.status,
        capacityMinutes: candidateCore.capacityMinutes,
        availableMinutes: candidateCore.availableMinutes,
        requiredMinutes: candidateCore.requiredMinutes,
      };
    }
  }

  return {
    status,
    canGenerate,
    feasible: core.feasible,
    totalTopics,
    includedCount,
    excludedCount,
    topicMinutes: core.topicMinutes,
    revisionMinutes: core.revisionMinutes,
    bufferMinutes: core.bufferMinutes,
    mockMinutes: core.mockMinutes,
    requiredMinutes: core.requiredMinutes,
    requiredHours: roundHours(core.requiredMinutes),
    requiredStudyDays: core.requiredStudyDays,
    availableMinutes: core.availableMinutes,
    availableHours: core.availableMinutes == null ? null : roundHours(core.availableMinutes),
    availableStudyDays: core.availableStudyDays,
    dailyMinutes: core.dailyMinutes,
    capacityMinutes: core.capacityMinutes,
    capacityHours: roundHours(core.capacityMinutes),
    startDate,
    targetDeadline: targetDate || null,
    plannedEndDate: core.plannedEndDate,
    plannedStudyDates: core.plannedStudyDates,
    freeStudyDays: core.freeStudyDays,
    intensity: intensityInfo.value,
    level,
    includeRevision: Boolean(includeRevision),
    includeMock: Boolean(includeMock),
    reasons,
    notes,
    suggestions,
  };
}

/** Trim the feasibility result to the parts worth storing or showing later. */
export function feasibilityForStorage(feas) {
  if (!feas) return {};
  return {
    status: feas.status,
    feasible: feas.feasible,
    canGenerate: feas.canGenerate,
    totalTopics: feas.totalTopics,
    includedCount: feas.includedCount,
    excludedCount: feas.excludedCount,
    requiredMinutes: feas.requiredMinutes,
    requiredHours: feas.requiredHours,
    availableMinutes: feas.availableMinutes,
    availableHours: feas.availableHours,
    availableStudyDays: feas.availableStudyDays,
    requiredStudyDays: feas.requiredStudyDays,
    dailyMinutes: feas.dailyMinutes,
    capacityMinutes: feas.capacityMinutes,
    topicMinutes: feas.topicMinutes,
    revisionMinutes: feas.revisionMinutes,
    bufferMinutes: feas.bufferMinutes,
    mockMinutes: feas.mockMinutes,
    plannedEndDate: feas.plannedEndDate,
    targetDeadline: feas.targetDeadline,
    freeStudyDays: feas.freeStudyDays,
    intensity: feas.intensity,
    level: feas.level,
    includeRevision: feas.includeRevision,
    includeMock: feas.includeMock,
    notes: feas.notes ?? [],
    reasons: feas.reasons ?? [],
  };
}
