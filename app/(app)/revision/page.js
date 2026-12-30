import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import RevisionView from "@/components/revision/revision-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadRevisionWorkspace } from "@/lib/data/performance";
import { computeMasteryLevel } from "@/lib/mastery/mastery";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "Revision Center" };

export default async function RevisionPage() {
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadRevisionWorkspace(supabase, claims.sub);

  if (error || !data) {
    return (
      <div>
        <PageHeader
          eyebrow="Revision"
          title="Revision Center"
          description="Schedule spaced revisions for weak topics."
        />
        <ErrorState
          title="Could not load your revision workspace"
          description="Check that the SQL migrations have been run, then try again."
        />
      </div>
    );
  }

  const masteryMap = new Map(
    (data.mastery ?? []).map((row) => [
      row.topic_id,
      { row, computed: computeMasteryLevel(row) },
    ]),
  );

  const incompleteMistakesCountMap = new Map();
  for (const row of data.mistakes ?? []) {
    if (!row.topic_id) continue;
    incompleteMistakesCountMap.set(
      row.topic_id,
      (incompleteMistakesCountMap.get(row.topic_id) ?? 0) + 1,
    );
  }

  return (
    <RevisionView
      revisions={data.revisions}
      topics={data.topics}
      subjects={data.subjects}
      masteryMap={masteryMap}
      incompleteMistakesCountMap={incompleteMistakesCountMap}
      profile={data.profile ?? { revision_intervals: [1, 3, 7, 14, 30] }}
      today={todayString().slice(0, 10)}
    />
  );
}
