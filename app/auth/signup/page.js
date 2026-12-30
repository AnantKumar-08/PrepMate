import Link from "next/link";
import SignupForm from "@/components/auth/signup-form";

export const metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <div>
      <div className="mb-7">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Create your account</h1>
        <p className="mt-1.5 text-sm text-ink-muted">
          Start turning your syllabus into a daily study plan.
        </p>
      </div>

      <div className="rounded-xl border border-line bg-panel/70 p-5 sm:p-6">
        <SignupForm />
      </div>

      <p className="mt-6 text-center text-sm text-ink-muted">
        Already have an account?{" "}
        <Link
          href="/auth/login"
          className="rounded font-medium text-accent underline-offset-4 hover:text-cyan-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
