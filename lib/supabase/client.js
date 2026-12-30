"use client";

import { createBrowserClient } from "@supabase/ssr";
import { getSupabaseConfig } from "@/lib/supabase/env";

/**
 * Browser Supabase client (session is stored in cookies).
 * Call this inside event handlers or effects, not at module scope.
 * Throws a readable error when the environment is not configured.
 */
export function createClient() {
  const { url, key, configured } = getSupabaseConfig();
  if (!configured) {
    throw new Error(
      "Supabase is not configured. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local, then restart the server.",
    );
  }
  return createBrowserClient(url, key);
}
