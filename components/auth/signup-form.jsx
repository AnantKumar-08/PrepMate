"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff, Mail } from "lucide-react";
import Button, { buttonClass } from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import { signupSchema } from "@/lib/validation/auth";
import { fieldErrors } from "@/lib/validation/helpers";
import { mapAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

export default function SignupForm() {
  const router = useRouter();
  const [values, setValues] = useState({
    fullName: "",
    email: "",
    password: "",
    confirmPassword: "",
  });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [sentEmail, setSentEmail] = useState("");

  function update(field) {
    return (event) => {
      const { value } = event.target;
      setValues((prev) => ({ ...prev, [field]: value }));
      if (errors[field]) setErrors((prev) => ({ ...prev, [field]: undefined }));
    };
  }

  async function onSubmit(event) {
    event.preventDefault();
    if (loading) return;
    setFormError("");

    const parsed = signupSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email: parsed.data.email,
        password: parsed.data.password,
        options: {
          data: { full_name: parsed.data.fullName },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        },
      });

      if (error) {
        setFormError(mapAuthError(error));
        setLoading(false);
        return;
      }

      // Supabase hides existing accounts by returning a user with no identities.
      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setFormError("An account with this email already exists. Try signing in.");
        setLoading(false);
        return;
      }

      // Email confirmation is off: a session exists right away.
      if (data?.session) {
        router.replace("/onboarding");
        router.refresh();
        return;
      }

      setSentEmail(parsed.data.email);
      setLoading(false);
    } catch (error) {
      setFormError(mapAuthError(error));
      setLoading(false);
    }
  }

  if (sentEmail) {
    return (
      <div className="rounded-xl border border-line bg-panel/70 p-6">
        <span className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-accent/30 bg-accent/10 text-accent">
          <Mail className="h-5 w-5" aria-hidden="true" />
        </span>
        <h2 className="text-lg font-semibold tracking-tight text-ink">Check your email</h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          We sent a confirmation link to{" "}
          <span className="font-medium text-ink">{sentEmail}</span>. Open the link in that email
          to finish creating your account.
        </p>
        <p className="mt-3 text-xs leading-relaxed text-ink-faint">
          Do not see it? Check the spam folder, or wait a minute and try again.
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

      <Field label="Full name" htmlFor="fullName" error={errors.fullName}>
        <Input
          id="fullName"
          name="fullName"
          autoComplete="name"
          placeholder="Your name"
          value={values.fullName}
          onChange={update("fullName")}
          aria-invalid={errors.fullName ? "true" : undefined}
          aria-describedby={errors.fullName ? "fullName-error" : undefined}
          disabled={loading}
          required
        />
      </Field>

      <Field label="Email" htmlFor="email" error={errors.email}>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="you@example.com"
          value={values.email}
          onChange={update("email")}
          aria-invalid={errors.email ? "true" : undefined}
          aria-describedby={errors.email ? "email-error" : undefined}
          disabled={loading}
          required
        />
      </Field>

      <Field
        label="Password"
        htmlFor="password"
        error={errors.password}
        hint="At least 8 characters."
      >
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="new-password"
            placeholder="Create a password"
            className="pr-11"
            value={values.password}
            onChange={update("password")}
            aria-invalid={errors.password ? "true" : undefined}
            aria-describedby={
              errors.password ? "password-error" : "password-hint"
            }
            disabled={loading}
            required
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-2 text-ink-faint transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            {showPassword ? (
              <EyeOff className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Eye className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </Field>

      <Field label="Confirm password" htmlFor="confirmPassword" error={errors.confirmPassword}>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Repeat your password"
          value={values.confirmPassword}
          onChange={update("confirmPassword")}
          aria-invalid={errors.confirmPassword ? "true" : undefined}
          aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined}
          disabled={loading}
          required
        />
      </Field>

      <Button type="submit" loading={loading} className="w-full" size="lg">
        {loading ? "Creating account…" : "Create account"}
      </Button>

      <p className="text-center text-xs leading-relaxed text-ink-faint">
        By creating an account you agree to use PrepTrack for your own study planning.
      </p>
    </form>
  );
}
