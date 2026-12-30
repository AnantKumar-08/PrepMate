/**
 * Read public Supabase connection values from the environment.
 * Supports the legacy anon key name and the newer publishable key name.
 * Only NEXT_PUBLIC_ values are read here. Never add a service-role key.
 */
export function getSupabaseConfig() {
  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim();
  const key = (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    ""
  ).trim();
  return { url, key, configured: Boolean(url && key) };
}
