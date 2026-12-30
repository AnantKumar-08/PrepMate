import { notFound, redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import ErrorState from "@/components/ui/error-state";
import PlanProposal from "@/components/plans/plan-proposal";
import { createClient, getClaims } from "@/lib/supabase/server";
import { isUuid } from "@/lib/validation/common";
import { loadPlanProposal } from "@/lib/data/plans";
import { getAiPublicInfo } from "@/lib/ai/provider";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "Study plan proposal" };

export default async function PlanProposalPage({ params }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadPlanProposal(supabase, claims.sub, id);
  if (error) {
    return (
      <div>
        <PageHeader
          eyebrow="AI study plan"
          title="Study plan proposal"
          description="Review and edit the proposed plan before you approve it."
        />
        <ErrorState
          title="Could not load this plan proposal"
          description="Check that SQL migrations 0001 to 0006 have been run, then try again."
        />
      </div>
    );
  }
  if (!data) notFound();

  const status = data.generation.status;
  if (status !== "proposed" && status !== "approved") notFound();

  const ai = getAiPublicInfo();

  return (
    <PlanProposal
      proposal={data.generation}
      days={data.days}
      goal={data.goal}
      topics={data.topics}
      taskCounts={data.taskCounts}
      ai={ai}
      today={todayString()}
    />
  );
}
