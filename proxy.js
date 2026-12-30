import { updateSession } from "@/lib/supabase/proxy";

/**
 * Next.js 16 proxy (the former middleware.js). Runs before matched requests:
 * refreshes the Supabase session and redirects unauthenticated users away
 * from protected app routes.
 */
export async function proxy(request) {
  return updateSession(request);
}

export const config = {
  matcher: [
    // Skip API routes (they check auth themselves), Next internals and static files.
    "/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
};
