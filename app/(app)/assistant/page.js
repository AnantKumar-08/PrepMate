import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import AssistantView from "@/components/assistant/assistant-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadAssistantSnapshot } from "@/lib/data/assistant";
import { buildAssistantContext, buildAssistantSummary } from "@/lib/assistant/context";
import { getAiPublicInfo } from "@/lib/ai/provider";
import { todayString } from "@/lib/goals/duration";

export const metadata = { title: "AI Study Assistant" };

export default async function AssistantPage() {
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const ai = getAiPublicInfo();
  const { data, error } = await loadAssistantSnapshot(supabase, claims.sub);

  if (error || !data) {
    return (
      <div>
        <PageHeader
          eyebrow="AI Study Assistant"
          title="AI Study Assistant"
          description="Ask questions about your own progress and get study suggestions."
        />
        <ErrorState
          title="Could not load your study data"
          description="Check that the SQL migrations have been run, then try again."
        />
      </div>
    );
  }

  const context = buildAssistantContext(data, todayString().slice(0, 10));
  const summary = buildAssistantSummary(context);

  return <AssistantView ai={ai} summary={summary} />;
}
