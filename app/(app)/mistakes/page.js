import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import MistakesView from "@/components/mistakes/mistakes-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadMistakesWorkspace } from "@/lib/data/performance";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "Mistake Book" };

export default async function MistakesPage() {
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadMistakesWorkspace(supabase, claims.sub);

  if (error || !data) {
    return (
      <div>
        <PageHeader eyebrow="Mistake Book" title="Mistake Book" description="Keep questions you got wrong for revision." />
        <ErrorState title="Could not load your mistake book" description="Check that the SQL migrations have been run, then try again." />
      </div>
    );
  }

  return (
    <MistakesView
      mistakes={data.mistakes}
      topics={data.topics}
      subjects={data.subjects}
      today={todayString().slice(0, 10)}
    />
  );
}
