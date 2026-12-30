import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import ErrorState from "@/components/ui/error-state";
import SyllabusManager from "@/components/syllabus/syllabus-manager";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadSyllabusList } from "@/lib/data/syllabus";
import { getAiPublicInfo } from "@/lib/ai/provider";

export const metadata = { title: "Syllabus Manager" };

const STATUSES = ["all", "draft", "approved"];

export default async function SyllabusPage({ searchParams }) {
  const sp = await searchParams;
  const requested = sp?.status;
  const status = STATUSES.includes(requested) ? requested : "all";

  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const [listRes, goalsRes] = await Promise.all([
    loadSyllabusList(supabase, claims.sub, status),
    supabase
      .from("academic_goals")
      .select("id, title, status")
      .eq("user_id", claims.sub)
      .order("created_at", { ascending: false }),
  ]);

  const aiInfo = getAiPublicInfo();

  if (listRes.error || goalsRes.error) {
    return (
      <div>
        <PageHeader
          eyebrow="Syllabus"
          title="Syllabus Manager"
          description="Upload a syllabus PDF, review the extracted topics and approve the checklist."
        />
        <ErrorState
          title="Could not load your syllabuses"
          description="Check that SQL migrations 0001 to 0006 have been run, then reload the page."
        />
      </div>
    );
  }

  return (
    <SyllabusManager
      syllabuses={listRes.data ?? []}
      goals={goalsRes.data ?? []}
      status={status}
      aiInfo={aiInfo}
    />
  );
}
