import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import FocusView from "@/components/focus/focus-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadFocusWorkspace } from "@/lib/data/focus";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "Focus Mode" };

export default async function FocusPage() {
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadFocusWorkspace(supabase, claims.sub);

  if (error || !data) {
    return (
      <div>
        <PageHeader
          eyebrow="Focus Mode"
          title="Focus Mode"
          description="A distraction-free timer that saves each focus session to your account."
        />
        <ErrorState
          title="Could not load your focus sessions"
          description="Check that the SQL migrations have been run, then try again."
        />
      </div>
    );
  }

  return (
    <FocusView
      sessions={data.sessions}
      goals={data.goals}
      subjects={data.subjects}
      topics={data.topics}
      today={todayString().slice(0, 10)}
    />
  );
}
