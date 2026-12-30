import Link from "next/link";
import LoginForm from "@/components/auth/login-form";

export const metadata = { title: "Sign in" };

const NOTICES = {
  link_invalid: "That link is invalid or has expired. Request a new one and try again.",
  missing_code: "That link is incomplete. Request a new one and try again.",
  not_configured: "Supabase is not configured yet. Add your keys to .env.local and restart.",
};

export default async function LoginPage({ searchParams }) {
  const params = (await searchParams) ?? {};
  const nextPath = typeof params.next === "string" ? params.next : "";
  const notice = typeof params.error === "string" ? NOTICES[params.error] : "";

  return (
    <div>
      <div className="mb-7">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Welcome back</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Sign in to continue your preparation.
        </p>
      </div>

      <div className="rounded-xl border border-line bg-panel/70 p-5 sm:p-6">
        <LoginForm nextPath={nextPath} notice={notice} />
      </div>

      <p className="mt-6 text-center text-sm text-ink-muted">
        New to PrepTrack?{" "}
        <Link
          href="/auth/signup"
          className="rounded font-medium text-accent underline-offset-4 hover:text-cyan-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
