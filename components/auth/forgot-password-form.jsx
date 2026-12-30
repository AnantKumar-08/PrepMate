"use client";

import { useState } from "react";
import Link from "next/link";
import { Mail } from "lucide-react";
import Button, { buttonClass } from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import { forgotPasswordSchema } from "@/lib/validation/auth";
import { fieldErrors } from "@/lib/validation/helpers";
import { mapAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

export default function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(event) {
    event.preventDefault();
    if (loading) return;
    setFormError("");

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.resetPasswordForEmail(parsed.data.email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/auth/reset-password`,
      });
      if (error) {
        setFormError(mapAuthError(error));
        setLoading(false);
        return;
      }
      setSent(true);
      setLoading(false);
    } catch (error) {
      setFormError(mapAuthError(error));
      setLoading(false);
    }
  }

  if (sent) {
    return (
      <div className="rounded-xl border border-line bg-panel/70 p-6">
        <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
          <Mail className="h-5 w-5" aria-hidden="true" />
        </span>
        <h2 className="text-lg font-semibold tracking-tight text-ink">Check your email</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          If an account exists for <span className="font-medium text-ink">{email}</span>, a password
          reset link is on the way. Open it to choose a new password.
        </p>
        <p className="mt-3 text-xs leading-relaxed text-ink-faint">
          The link expires after a short time. You can request another one if needed.
        </p>
        <Link href="/auth/login" className={buttonClass({ variant: "secondary", className: "mt-6" })}>
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formError ? (
        <div
          role="alert"
          className="rounded-lg border border-bad/30 bg-bad/10 px-3.5 py-2.5 text-sm leading-relaxed text-rose-200"
        >
          {formError}
        </div>
      ) : null}

      <Field label="Email" htmlFor="email" error={errors.email}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => {
            setEmail(event.target.value);
            if (errors.email) setErrors({});
          }}
          aria-invalid={errors.email ? "true" : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
          disabled={loading}
          required
        />
      </Field>

      <Button type="submit" loading={loading} className="w-full" size="lg">
        {loading ? "Sending link…" : "Send reset link"}
      </Button>

      <p className="text-center text-sm text-ink-muted">
        Remembered it?{" "}
        <Link
          href="/auth/login"
          className="rounded font-medium text-accent underline-offset-4 hover:text-cyan-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          Sign in
        </Link>
      </p>
    </form>
  );
}
