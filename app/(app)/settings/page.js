import { redirect } from "next/navigation";
import PageHeader from "@/components/layout/page-header";
import ProfileForm from "@/components/profile/profile-form";
import ErrorState from "@/components/ui/error-state";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createClient, getClaims } from "@/lib/supabase/server";

export const metadata = { title: "Settings" };

export default async function SettingsPage() {
  const supabase = await createClient();
  const claims = await getClaims(supabase);
  if (!claims?.sub) redirect("/auth/login");

  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", claims.sub)
    .maybeSingle();

  return (
    <div>
      <PageHeader
        eyebrow="Account"
        title="Settings"
        description="Your study profile and account details."
      />

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Study profile</CardTitle>
            <CardDescription>
              PrepTrack uses these details to suggest realistic study plans.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {profileError ? (
              <ErrorState
                title="Your profile could not be loaded"
                description="The database tables may not exist yet. Run the SQL migrations from SETUP.md, then reload this page."
              />
            ) : (
              <ProfileForm
                initial={profile ?? { full_name: claims.user_metadata?.full_name ?? "" }}
                mode="settings"
              />
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Account</CardTitle>
            <CardDescription>Signed in as {claims.email || "your account"}.</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-relaxed text-ink-muted">
              To change your password, sign out and use{" "}
              <span className="text-ink">&ldquo;Forgot password?&rdquo;</span> on the sign-in page.
              PrepTrack will email you a reset link.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
