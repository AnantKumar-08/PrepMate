import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import GoalsView from "@/components/goals/goals-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadGoalsWorkspace } from "@/lib/data/study";
import { loadApprovedSyllabusesForPlanning } from "@/lib/data/plans";
import { buildGoalCards } from "@/lib/goals/view";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "My Goals" };

const STATUSES = ["active", "paused", "archived", "all"];

export default async function GoalsPage({ searchParams }) {
  const sp = await searchParams;
  const requested = sp?.status;
  const status = STATUSES.includes(requested) ? requested : "active";

  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const [{ data: workspace, error }, { data: profile }, syllabusesRes] = await Promise.all([
    loadGoalsWorkspace(supabase, claims.sub),
    supabase
      .from("profiles")
      .select("subjects, preparation_level")
      .eq("id", claims.sub)
      .maybeSingle(),
    loadApprovedSyllabusesForPlanning(supabase, claims.sub),
  ]);

  const today = todayString();

  if (error || !workspace) {
    return (
      <div>
        <PageHeader
          eyebrow="Plan"
          title="My Goals"
          description="Create academic goals, set flexible deadlines and track progress."
        />
        <ErrorState
          title="Could not load your goals"
          description="Check that the SQL migrations have been run, then try again."
        />
      </div>
    );
  }

  const goalCards = buildGoalCards(workspace, today);
  const defaultSubjects = Array.isArray(profile?.subjects) ? profile.subjects : [];

  return (
    <GoalsView
      goals={goalCards}
      status={status}
      today={today}
      defaultSubjects={defaultSubjects}
      approvedSyllabuses={syllabusesRes?.data ?? []}
      defaultLevel={profile?.preparation_level ?? ""}
    />
  );
}
