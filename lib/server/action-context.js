import "server-only";

import { createClient, getClaims } from "@/lib/supabase/server";

/**
 * Shared context for Server Actions. Returns the request-scoped Supabase
 * client and the verified user id from the access token claims, or an error
 * message that can be shown to the user.
 */
export async function getActionContext() {
  const supabase = await createClient();
  if (!supabase) {
    return {
      error: "Supabase is not configured. Add your keys to .env.local and restart the server.",
    };
  }
  const claims = await getClaims(supabase);
  if (!claims?.sub) {
    return { error: "Your session has expired. Sign in again." };
  }
  return { supabase, userId: claims.sub };
}
