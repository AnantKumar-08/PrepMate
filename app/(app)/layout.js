import { redirect } from "next/navigation";
import AppShell from "@/components/layout/app-shell";
import SetupNotice from "@/components/layout/setup-notice";
import { createClient, getClaims } from "@/lib/supabase/server";

// Every page in this group reads the user session, so never prerender it.
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }) {
  const supabase = await createClient();

  if (!supabase) {
    return (
      <main id="main-content" className="mx-auto flex min-h-dvh max-w-xl items-center px-4 py-16">
        <SetupNotice />
      </main>
    );
  }

  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("full_name, onboarding_completed")
    .eq("id", claims.sub)
    .maybeSingle();

  const user = {
    email: claims.email ?? "",
    fullName: profile?.full_name || claims.user_metadata?.full_name || "",
  };

  return <AppShell user={user}>{children}</AppShell>;
}
