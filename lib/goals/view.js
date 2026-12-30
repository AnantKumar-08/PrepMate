import { computeTimeline } from "@/lib/goals/duration";
import { calculateProgress, calculateSubjectProgress } from "@/lib/progress";

/**
 * Plain view models built on the server and passed to client components.
 * They contain only serializable values.
 */

/** One card per goal: goal row + derived progress, timeline and counts. */
export function buildGoalCards({ goals = [], subjects = [], topics = [], tasks = [] }, today) {
  return goals.map((goal) => {
    const goalTopics = topics.filter((topic) => topic.goal_id === goal.id);
    const goalTasks = tasks.filter((task) => task.goal_id === goal.id);
    const progress = calculateProgress({ topics: goalTopics, tasks: goalTasks, today });
    return {
      ...goal,
      progress,
      timeline: computeTimeline(goal, today),
      subjectCount: subjects.filter((subject) => subject.goal_id === goal.id).length,
      topicCount: goalTopics.length,
    };
  });
}

/** Subjects of one goal with their topics, completion flags and progress. */
export function buildSubjectViews({ subjects = [], topics = [], tasks = [] }, goalId, today) {
  return subjects
    .filter((subject) => subject.goal_id === goalId)
    .map((subject) => {
      const subjectTopics = topics.filter((topic) => topic.subject_id === subject.id);
      const progress = calculateSubjectProgress(subject, subjectTopics, tasks, today);
      const completed = new Set(progress.completedTopicIds);
      return {
        id: subject.id,
        goal_id: subject.goal_id,
        name: subject.name,
        color: subject.color ?? null,
        progress,
        topics: subjectTopics.map((topic) => ({
          id: topic.id,
          goal_id: topic.goal_id,
          subject_id: topic.subject_id,
          name: topic.name,
          chapter_name: topic.chapter_name ?? null,
          description: topic.description ?? null,
          difficulty: topic.difficulty ?? null,
          importance: topic.importance ?? null,
          estimated_hours: topic.estimated_hours ?? null,
          is_complete: completed.has(topic.id),
        })),
      };
    });
}
