import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import MasteryView from "@/components/mastery/mastery-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { isUuid } from "@/lib/validation/common";
import { loadMasteryWorkspace } from "@/lib/data/performance";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "Subjects & Topics" };

export default async function SubjectsPage({ searchParams }) {
  const sp = await searchParams;
  const requestedGoal = typeof sp?.goal === "string" && isUuid(sp.goal) ? sp.goal : null;

  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadMasteryWorkspace(supabase, claims.sub);

  if (error || !data) {
    return (
      <div>
        <PageHeader
          eyebrow="Plan"
          title="Subjects & Topics"
          description="See every subject and topic across your goals."
        />
        <ErrorState
          title="Could not load your subjects"
          description="Check that the SQL migrations have been run, then try again."
        />
      </div>
    );
  }

  return (
    <MasteryView
      goals={data.goals}
      subjects={data.subjects}
      topics={data.topics}
      tasks={data.tasks}
      mastery={data.mastery}
      requestedGoal={requestedGoal}
      today={todayString()}
    />
  );
}
