import { isTaskMissed } from "@/lib/planner/tasks";

/**
 * Progress calculation — one shared formula for goals, subjects and the UI.
 *
 * 1. A topic is complete when at least one study task linked to that topic
 *    (study_tasks.topic_id = topics.id) is complete.
 * 2. If the goal (or subject) has at least one topic:
 *        progress = completed topics / total topics
 *    Tasks linked to a topic count once, through their topic. They are not
 *    added again to the task total.
 * 3. If there are no topics yet:
 *        progress = completed tasks / total tasks
 * 4. With no topics and no tasks, progress is 0% (basis "empty").
 *
 * Completion is never stored on topics or goals, so it cannot double-count
 * or drift from the tasks.
 */
export function calculateProgress({ topics = [], tasks = [], today = null }) {
  const topicIds = new Set(topics.map((topic) => topic.id));
  const completedTopicIds = new Set();

  let completedTaskCount = 0;
  let pendingTaskCount = 0;
  let missedTaskCount = 0;
  let completedLinkedTaskCount = 0;

  for (const task of tasks) {
    if (task.is_completed) {
      completedTaskCount += 1;
      if (task.topic_id && topicIds.has(task.topic_id)) {
        completedTopicIds.add(task.topic_id);
        completedLinkedTaskCount += 1;
      }
    } else {
      pendingTaskCount += 1;
      if (today && isTaskMissed(task, today)) missedTaskCount += 1;
    }
  }

  let basis = "empty";
  let total = 0;
  let completed = 0;

  if (topics.length > 0) {
    basis = "topics";
    total = topics.length;
    completed = completedTopicIds.size;
  } else if (tasks.length > 0) {
    basis = "tasks";
    total = tasks.length;
    completed = completedTaskCount;
  }

  const percentage = total > 0 ? Math.round((completed / total) * 100) : 0;

  return {
    basis,
    total,
    completed,
    percentage,
    topicCount: topics.length,
    completedTopicCount: completedTopicIds.size,
    completedTopicIds: [...completedTopicIds],
    taskCount: tasks.length,
    completedTaskCount,
    pendingTaskCount,
    missedTaskCount,
    completedLinkedTaskCount,
  };
}

/**
 * Progress for one subject. It uses the same formula as goals, limited to the
 * subject's topics and the tasks linked to that subject or its topics.
 */
export function calculateSubjectProgress(subject, subjectTopics, allTasks, today = null) {
  const topicIds = new Set(subjectTopics.map((topic) => topic.id));
  const subjectTasks = allTasks.filter(
    (task) =>
      task.subject_id === subject.id || (task.topic_id && topicIds.has(task.topic_id)),
  );
  return calculateProgress({ topics: subjectTopics, tasks: subjectTasks, today });
}

/** Plain-language explanation shown under every progress bar. */
export function progressBasisText(progress) {
  if (!progress) return "";
  if (progress.basis === "topics") {
    return `Based on ${progress.completed} of ${progress.total} ${
      progress.total === 1 ? "topic" : "topics"
    } completed. A topic is complete when at least one linked task is completed.`;
  }
  if (progress.basis === "tasks") {
    return `Based on ${progress.completed} of ${progress.total} ${
      progress.total === 1 ? "task" : "tasks"
    } completed. This goal has no topics yet.`;
  }
  return "No topics or tasks yet.";
}
