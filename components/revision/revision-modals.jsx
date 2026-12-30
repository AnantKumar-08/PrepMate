"use client";

import AddRevisionModal from "./revision-add-modal";
import CompleteRevisionModal from "./revision-complete-modal";
import RescheduleModal from "./revision-reschedule-modal";
import IntervalsModal from "./revision-intervals-modal";

/**
 * Mounts one revision modal at a time. Each modal mounts fresh when opened,
 * so its form always starts from current values.
 */
export default function RevisionModals({
  addModal,
  completeModal,
  rescheduleModal,
  intervalsModal,
  onClose,
  onSaved,
  today,
  incompleteTopics = [],
  profile,
  profileIntervals = [],
}) {
  return (
    <>
      {addModal ? (
        <AddRevisionModal
          open
          onClose={onClose}
          onSaved={onSaved}
          incompleteTopics={incompleteTopics}
          profileIntervals={profileIntervals}
          today={today}
        />
      ) : null}

      {completeModal ? (
        <CompleteRevisionModal
          open
          revision={completeModal}
          onClose={onClose}
          onSaved={onSaved}
          today={today}
          profileIntervals={profileIntervals}
        />
      ) : null}

      {rescheduleModal ? (
        <RescheduleModal
          open
          revision={rescheduleModal}
          onClose={onClose}
          onSaved={onSaved}
          today={today}
        />
      ) : null}

      {intervalsModal ? (
        <IntervalsModal
          open
          onClose={onClose}
          onSaved={onSaved}
          profile={profile}
        />
      ) : null}
    </>
  );
}
