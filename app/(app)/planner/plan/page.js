import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import ErrorState from "@/components/ui/error-state";
import PlanGoalChooser from "@/components/plans/plan-goal-chooser";
import PlanBuilder from "@/components/plans/plan-builder";
import { createClient, getClaims } from "@/lib/supabase/server";
import { isUuid } from "@/lib/validation/common";
import { loadPlanBuilder, loadPlanChooser } from "@/lib/data/plans";
import { getAiPublicInfo } from "@/lib/ai/provider";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "AI study plan" };

export default async function PlanPage({ searchParams }) {
  const sp = await searchParams;
  const goalId = typeof sp?.goal === "string" ? sp.goal : "";

  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const ai = getAiPublicInfo();
  const today = todayString();

  if (goalId && isUuid(goalId)) {
    const { data, error } = await loadPlanBuilder(supabase, claims.sub, goalId);
    if (error) {
      return (
        <div>
          <PageHeader
            eyebrow="AI study plan"
            title="Build a study plan"
            description="Set your study time and topics, check feasibility, then generate a proposal."
          />
          <ErrorState
            title="Could not load this goal"
            description="Check that SQL migrations 0001 to 0006 have been run, then try again."
          />
        </div>
      );
    }
    if (!data) redirect("/planner/plan");

    return (
      <PlanBuilder
        goal={data.goal}
        topics={data.topics}
        profile={data.profile}
        proposals={data.proposals}
        ai={ai}
        today={today}
      />
    );
  }

  if (goalId) redirect("/planner/plan");

  const { data, error } = await loadPlanChooser(supabase, claims.sub);
  if (error || !data) {
    return (
      <div>
        <PageHeader
          eyebrow="Study plan"
          title="AI study plan"
          description="Turn your topics into a day-wise study plan that you review and approve."
        />
        <ErrorState
          title="Could not load your study plan workspace"
          description="Check that SQL migrations 0001 to 0006 have been run, then try again."
        />
      </div>
    );
  }

  return (
    <PlanGoalChooser
      goals={data.goals}
      syllabuses={data.syllabuses}
      ai={ai}
      today={today}
      defaultLevel={data.defaultLevel}
    />
  );
}
