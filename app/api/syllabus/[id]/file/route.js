import { createClient, getClaims } from "@/lib/supabase/server";
import { fetchOwned } from "@/lib/server/ownership";
import { isUuid } from "@/lib/validation/common";

export const runtime = "nodejs";

/**
 * Open the private PDF for one syllabus.
 * The bucket is private, so this checks the session and the owner first, then
 * redirects to a short-lived signed URL (60 seconds). No public URL exists.
 */
export async function GET(request, { params }) {
  const { id } = await params;
  if (!isUuid(id)) {
    return Response.json({ ok: false, message: "File not found." }, { status: 404 });
  }

  const supabase = await createClient();
  if (!supabase) {
    return Response.json(
      { ok: false, message: "Supabase is not configured." },
      { status: 500 },
    );
  }
  const claims = await getClaims(supabase);
  if (!claims?.sub) {
    return Response.json({ ok: false, message: "Sign in to open this file." }, { status: 401 });
  }

  const owned = await fetchOwned(supabase, "syllabuses", id, claims.sub, "id, source_file_path");
  if (owned.error) {
    return Response.json(
      { ok: false, message: "Could not load the file. Try again." },
      { status: 500 },
    );
  }
  if (!owned.row || !owned.row.source_file_path) {
    return Response.json(
      { ok: false, message: "No PDF file is stored for this syllabus." },
      { status: 404 },
    );
  }

  const { data, error } = await supabase.storage
    .from("syllabi")
    .createSignedUrl(owned.row.source_file_path, 60);
  if (error || !data?.signedUrl) {
    console.error("[syllabus] signed URL failed:", error?.message || "no URL returned");
    return Response.json(
      { ok: false, message: "Could not open the PDF. Try again." },
      { status: 500 },
    );
  }

  return Response.redirect(data.signedUrl, 302);
}
