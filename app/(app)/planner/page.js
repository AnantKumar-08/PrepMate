import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import PlannerView from "@/components/planner/planner-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadPlannerWorkspace } from "@/lib/data/study";
import { parseDateOnly, todayString } from "@/lib/goals/duration";

export const metadata = { title: "Daily Planner" };

const VIEWS = ["day", "week", "month", "list"];

export default async function PlannerPage({ searchParams }) {
  const sp = await searchParams;
  const requestedView = sp?.view;
  const view = VIEWS.includes(requestedView) ? requestedView : "day";
  const today = todayString();
  const requestedDate = typeof sp?.date === "string" ? sp.date : "";
  const date = parseDateOnly(requestedDate) ? requestedDate : today;

  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadPlannerWorkspace(supabase, claims.sub, {
    view,
    date,
    today,
  });

  if (error || !data) {
    return (
      <div>
        <PageHeader
          eyebrow="Plan"
          title="Daily Planner"
          description="Plan and track your study tasks."
        />
        <ErrorState
          title="Could not load your planner"
          description="Check that the SQL migrations have been run, then try again."
        />
      </div>
    );
  }

  return (
    <PlannerView
      view={view}
      date={date}
      today={today}
      tasks={data.tasks}
      goals={data.goals}
      subjects={data.subjects}
      topics={data.topics}
      profile={data.profile}
    />
  );
}
