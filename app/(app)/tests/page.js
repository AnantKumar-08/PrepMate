import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import TestsView from "@/components/tests/tests-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadTestsWorkspace } from "@/lib/data/performance";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "Mock Tests" };

export default async function TestsPage() {
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadTestsWorkspace(supabase, claims.sub);

  if (error || !data) {
    return (
      <div>
        <PageHeader
          eyebrow="Performance"
          title="Mock Tests"
          description="Record mock tests and see score, accuracy and subject trends."
        />
        <ErrorState
          title="Could not load your mock tests"
          description="Check that the SQL migrations have been run, then try again."
        />
      </div>
    );
  }

  return (
    <TestsView
      tests={data.tests}
      scores={data.scores}
      goals={data.goals}
      subjects={data.subjects}
      today={todayString()}
    />
  );
}
