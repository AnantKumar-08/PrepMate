import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import NotesView from "@/components/notes/notes-view";
import ErrorState from "@/components/ui/error-state";
import { createClient, getClaims } from "@/lib/supabase/server";
import { loadNotesWorkspace } from "@/lib/data/notes";

export const metadata = { title: "Notes & Bookmarks" };

export default async function NotesPage() {
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data, error } = await loadNotesWorkspace(supabase, claims.sub);

  if (error || !data) {
    return (
      <div>
        <PageHeader
          eyebrow="Notes & Bookmarks"
          title="Notes & Bookmarks"
          description="Study notes and saved resources linked to your goals, subjects and topics."
        />
        <ErrorState
          title="Could not load your notes and bookmarks"
          description="Check that the SQL migrations have been run, then try again."
        />
      </div>
    );
  }

  return (
    <NotesView
      notes={data.notes}
      bookmarks={data.bookmarks}
      goals={data.goals}
      subjects={data.subjects}
      topics={data.topics}
    />
  );
}
