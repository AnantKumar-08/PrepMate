import Link from "next/link";
import { redirect } from "next/navigation";
import ProfileForm from "@/components/profile/profile-form";
import SetupNotice from "@/components/layout/setup-notice";
import Brand from "@/components/brand";
import ErrorState from "@/components/ui/error-state";
import { buttonClass } from "@/components/ui/button";
import { createClient, getClaims } from "@/lib/supabase/server";

export const metadata = { title: "Welcome" };
export const dynamic = "force-dynamic";

export default async function OnboardingPage() {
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

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", claims.sub)
    .maybeSingle();

  return (
    <div className="relative min-h-dvh bg-canvas">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="bg-grid absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_top,black,transparent_70%)]" />
        <div className="absolute -top-32 left-1/3 h-80 w-80 rounded-full bg-accent/[0.06] blur-3xl" />
      </div>

      <main id="main-content" className="relative mx-auto w-full max-w-2xl px-4 py-10 sm:px-6">
        <div className="mb-8 flex items-center justify-between gap-4">
          <Brand />
          <Link href="/dashboard" className={buttonClass({ variant: "ghost", size: "sm" })}>
            Skip for now
          </Link>
        </div>

        <header className="mb-6">
          <p className="text-xs font-medium uppercase tracking-[0.16em] text-accent">Optional setup</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
            Set up your study profile
          </h1>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-ink-muted">
            These details help PrepTrack suggest realistic study plans. Fill in what you know now.
            You can change or skip everything here and complete it later in Settings.
          </p>
        </header>

        <div className="rounded-xl border border-line bg-panel/70 p-5 sm:p-6">
          {profileError ? (
            <ErrorState
              title="Your profile could not be loaded"
              description="The database tables may not exist yet. Run the SQL migrations from SETUP.md, then reload this page."
            />
          ) : (
            <ProfileForm
              initial={profile ?? { full_name: claims.user_metadata?.full_name ?? "" }}
              mode="onboarding"
            />
          )}
        </div>

        <p className="mt-5 text-xs leading-relaxed text-ink-faint">
          You can skip this step and add goals first. PrepTrack will keep your profile ready to
          update in Settings.
        </p>
      </main>
    </div>
  );
}
