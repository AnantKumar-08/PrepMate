"use client";

import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import Badge from "@/components/ui/badge";
import Button from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDisplayDate } from "@/lib/goals/duration";
import { formatMinutes } from "@/lib/planner/constants";

const STATUS_TITLES = {
  bad_dates: "Check your dates",
  bad_input: "Check your study time",
  past_deadline: "The target deadline has passed",
  no_topics: "No topics are included",
  no_study_days: "No study days in this range",
  infeasible: "This deadline looks too tight",
  too_many_topics: "Too many topics for one proposal",
  too_large: "This plan is too large for one proposal",
};

/**
 * Live feasibility result shown in the plan builder. All numbers come from
 * the pure computeFeasibility() check; the same check runs again on the server
 * before the AI call.
 */
export default function PlanFeasibilityPanel({
  feasibility,
  includedCount,
  onApplyDeadline,
  onApplyHours,
  onApplyHighImportance,
  onApplyIntensive,
}) {
  const {
    status,
    canGenerate,
    includedCount: countedTopics,
    totalTopics,
    requiredMinutes,
    availableMinutes,
    requiredStudyDays,
    availableStudyDays,
    plannedEndDate,
    capacityMinutes,
    targetDeadline,
    freeStudyDays,
    reasons = [],
    notes = [],
    suggestions = {},
  } = feasibility;

  const shownIncluded = typeof includedCount === "number" ? includedCount : countedTopics;
  const title = canGenerate ? "Your time looks enough" : STATUS_TITLES[status] ?? "This plan does not fit yet";
  const highImportance = suggestions.highImportance;
  const intensive = suggestions.intensive;
  const showAdjustments =
    !canGenerate &&
    !["no_topics", "bad_dates", "bad_input"].includes(status) &&
    (suggestions.deadline || suggestions.dailyHours || highImportance || intensive);

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <CardTitle>Feasibility check</CardTitle>
          <Badge variant={canGenerate ? "success" : "warning"}>
            {canGenerate ? "Ready for AI" : "Needs changes"}
          </Badge>
        </div>
        <CardDescription>
          PrepTrack compares the study time your topics need with the time you have. This check
          runs before AI is called.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <dl className="grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
          <div>
            <dt className="text-xs text-ink-faint">Topics included</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {shownIncluded} of {totalTopics}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-faint">Required study time</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {requiredMinutes > 0 ? `about ${formatMinutes(requiredMinutes)}` : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-faint">Available study time</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {targetDeadline
                ? availableMinutes != null
                  ? `about ${formatMinutes(availableMinutes)}`
                  : "—"
                : "No target deadline"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-faint">Study days</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {requiredStudyDays} needed
              {availableStudyDays != null ? ` / ${availableStudyDays} available` : ""}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-faint">Estimated finish</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {plannedEndDate ? formatDisplayDate(plannedEndDate, "d MMM yyyy") : "—"}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-ink-faint">Daily planning capacity</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {capacityMinutes > 0 ? formatMinutes(capacityMinutes) : "—"}
            </dd>
          </div>
        </dl>

        {canGenerate ? (
          <div className="rounded-lg border border-ok/30 bg-ok/[0.06] px-3.5 py-3 text-xs leading-relaxed text-emerald-100">
            <p className="flex items-center gap-2 text-sm font-medium text-ok">
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              {title}
            </p>
            {freeStudyDays != null && freeStudyDays > 0 && targetDeadline ? (
              <p className="mt-1">
                {freeStudyDays} {freeStudyDays === 1 ? "study day stays" : "study days stay"} free
                before {formatDisplayDate(targetDeadline, "d MMM yyyy")} for extra revision or rest.
              </p>
            ) : null}
          </div>
        ) : (
          <div
            role="alert"
            className="rounded-lg border border-warn/30 bg-warn/[0.06] px-3.5 py-3 text-xs leading-relaxed text-amber-100"
          >
            <p className="flex items-center gap-2 text-sm font-medium text-warn">
              <AlertTriangle className="h-4 w-4" aria-hidden="true" />
              {title}
            </p>
            {reasons.length > 0 ? (
              <ul className="mt-1.5 list-disc space-y-1 pl-4">
                {reasons.map((reason, index) => (
                  <li key={index}>{reason}</li>
                ))}
              </ul>
            ) : null}
          </div>
        )}

        {showAdjustments ? (
          <div className="space-y-2.5 rounded-lg border border-line bg-panel-2/40 p-3.5">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-ink-faint">
              Ways to make it fit
            </p>

            {suggestions.deadline ? (
              <div>
                <Button variant="secondary" size="sm" onClick={() => onApplyDeadline?.(suggestions.deadline)}>
                  Extend the deadline to {formatDisplayDate(suggestions.deadline, "d MMM yyyy")}
                </Button>
                <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                  Same topics, more study days. This target deadline is only for the plan; you
                  choose later whether to move the goal deadline.
                </p>
              </div>
            ) : null}

            {suggestions.dailyHours ? (
              <div>
                <Button variant="secondary" size="sm" onClick={() => onApplyHours?.(suggestions.dailyHours)}>
                  Use {suggestions.dailyHours} study hours per day
                </Button>
                <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                  More time each day. Check that you can keep this pace.
                </p>
              </div>
            ) : null}

            {highImportance ? (
              <div>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onApplyHighImportance?.(highImportance.topicIds)}
                >
                  Prioritize high-importance topics ({highImportance.count} of {shownIncluded})
                </Button>
                <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                  Keeps topics marked importance 4 or 5. {highImportance.excludedCount} lower
                  importance {highImportance.excludedCount === 1 ? "topic stays" : "topics stay"} in your
                  goal but leaves this plan.{" "}
                  {highImportance.fits
                    ? "This set fits your time."
                    : "This set still needs more time, so it does not fit yet."}
                </p>
              </div>
            ) : null}

            {intensive ? (
              <div>
                <Button variant="secondary" size="sm" onClick={() => onApplyIntensive?.()}>
                  Use an intensive schedule
                </Button>
                <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                  Uses your full daily hours (about {formatMinutes(intensive.capacityMinutes)} per
                  study day) with fewer breaks.{" "}
                  {intensive.fits
                    ? "This fits your time."
                    : "This alone is not enough; combine it with another change."}
                </p>
              </div>
            ) : null}

            {!["bad_dates", "no_topics"].includes(status) ? (
              <p className="text-xs leading-relaxed text-ink-muted">
                Or untick topics in the Topics section. Unticked topics stay in your goal and are
                never scheduled or counted in this plan.
              </p>
            ) : null}
          </div>
        ) : null}

        {notes.length > 0 ? (
          <div className="rounded-lg border border-line bg-panel-2/30 px-3.5 py-2.5 text-xs leading-relaxed text-ink-faint">
            <p className="flex items-center gap-1.5 font-medium text-ink-muted">
              <Info className="h-3.5 w-3.5" aria-hidden="true" />
              How these numbers are estimated
            </p>
            <ul className="mt-1 list-disc space-y-1 pl-4">
              {notes.map((note, index) => (
                <li key={index}>{note}</li>
              ))}
            </ul>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
