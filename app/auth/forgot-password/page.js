import ForgotPasswordForm from "@/components/auth/forgot-password-form";

export const metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <div>
      <div className="mb-7">
        <h1 className="text-2xl font-semibold tracking-tight text-ink">Forgot your password?</h1>
        <p className="mt-1.5 text-sm leading-relaxed text-ink-muted">
          Enter the email you signed up with. We will send you a link to choose a new password.
        </p>
      </div>

      <div className="rounded-xl border border-line bg-panel/70 p-5 sm:p-6">
        <ForgotPasswordForm />
      </div>
    </div>
  );
}
