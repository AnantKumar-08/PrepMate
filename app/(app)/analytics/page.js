import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import AnalyticsView from "@/components/analytics/analytics-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadAnalyticsWorkspace } from "@/lib/data/analytics";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "Analytics" };

export default async function AnalyticsPage() {
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadAnalyticsWorkspace(supabase, claims.sub);

  if (error || !data) {
    return (
      <div>
        <PageHeader
          eyebrow="Analytics"
          title="Analytics"
          description="Study hours, task completion, consistency and exam trends from your real data."
        />
        <ErrorState
          title="Could not load your analytics"
          description="Check that the SQL migrations have been run, then try again."
        />
      </div>
    );
  }

  return <AnalyticsView workspace={data} today={todayString().slice(0, 10)} />;
}
