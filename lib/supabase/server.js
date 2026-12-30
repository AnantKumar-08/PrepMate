import "server-only";

import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getSupabaseConfig } from "@/lib/supabase/env";

/**
 * Server Supabase client for Server Components, Server Actions and Route
 * Handlers. Returns null when the Supabase environment is missing so pages
 * can show a setup notice instead of crashing.
 */
export async function createClient() {
  const { url, key, configured } = getSupabaseConfig();
  if (!configured) return null;

  const cookieStore = await cookies();

  return createServerClient(url, key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component. The root proxy refreshes sessions,
          // so this can be safely ignored.
        }
      },
    },
  });
}

/**
 * Return the verified claims for the current request, or null.
 * Always uses getClaims() so the token signature is checked, never the
 * unverified cookie contents.
 */
export async function getClaims(supabase) {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (error) return null;
    return data?.claims ?? null;
  } catch {
    return null;
  }
}
