import { notFound, redirect } from "next/navigation";
import ErrorState from "@/components/ui/error-state";
import SyllabusReview from "@/components/syllabus/syllabus-review";
import { createClient, getClaims } from "@/lib/supabase/server";
import { isUuid } from "@/lib/validation/common";
import { loadSyllabusReview } from "@/lib/data/syllabus";
import { getAiPublicInfo } from "@/lib/ai/provider";

export const metadata = { title: "Syllabus review" };

export default async function SyllabusReviewPage({ params }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadSyllabusReview(supabase, claims.sub, id);

  if (error) {
    return (
      <ErrorState
        title="Could not load this syllabus"
        description="Check that SQL migrations 0001 to 0006 have been run, then reload the page."
      />
    );
  }
  if (!data) notFound();

  const { syllabus, tree, goals } = data;
  const extracted = syllabus.extracted_text ?? "";
  const ai = getAiPublicInfo();

  // Only send what the review screen needs. The full extracted text stays on
  // the server; a short preview is passed for the collapsible text view.
  const syllabusInfo = {
    id: syllabus.id,
    title: syllabus.title,
    exam_name: syllabus.exam_name,
    goal_id: syllabus.goal_id,
    status: syllabus.status,
    source_file_name: syllabus.source_file_name,
    source_file_size: syllabus.source_file_size,
    page_count: syllabus.page_count,
    extraction_confidence: syllabus.extraction_confidence,
    ai_provider: syllabus.ai_provider,
    ai_model: syllabus.ai_model,
    analyzed_at: syllabus.analyzed_at,
    analysis_notes: Array.isArray(syllabus.analysis_notes) ? syllabus.analysis_notes : [],
    has_file: Boolean(syllabus.source_file_path),
    updated_at: syllabus.updated_at,
  };

  return (
    <SyllabusReview
      syllabus={syllabusInfo}
      tree={tree}
      goals={goals}
      ai={ai}
      textPreview={extracted.slice(0, 4000)}
      textLength={extracted.length}
    />
  );
}
