import ResetPasswordForm from "@/components/auth/reset-password-form";

export const metadata = { title: "Reset password" };

export default function ResetPasswordPage() {
  return (
    <div>
      <div className="mb-7">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Choose a new password</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          Use at least 8 characters. You will stay signed in after the change.
        </p>
      </div>

      <div className="rounded-xl border border-line bg-panel/70 p-5 sm:p-6">
        <ResetPasswordForm />
      </div>
    </div>
  );
}
