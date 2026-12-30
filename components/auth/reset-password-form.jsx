"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, EyeOff } from "lucide-react";
import Button, { buttonClass } from "@/components/ui/button";
import Field from "@/components/ui/field";
import Input from "@/components/ui/input";
import Spinner from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { resetPasswordSchema } from "@/lib/validation/auth";
import { fieldErrors } from "@/lib/validation/helpers";
import { mapAuthError } from "@/lib/auth-errors";
import { createClient } from "@/lib/supabase/client";

export default function ResetPasswordForm() {
  const router = useRouter();
  const { toast } = useToast();
  const [status, setStatus] = useState("checking"); // checking | ready | invalid
  const [values, setValues] = useState({ password: "", confirmPassword: "" });
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const supabase = createClient();
        const { data, error } = await supabase.auth.getUser();
        if (!active) return;
        if (error || !data?.user) {
          setStatus("invalid");
          return;
        }
        setStatus("ready");
      } catch {
        if (active) setStatus("invalid");
      }
    })();
    return () => {
      active = false;
    };
  }, []);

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

    const parsed = resetPasswordSchema.safeParse(values);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setLoading(true);

    try {
      const supabase = createClient();
      const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
      if (error) {
        setFormError(mapAuthError(error));
        setLoading(false);
        return;
      }
      toast.success("Password updated", "You are signed in with your new password.");
      router.replace("/dashboard");
      router.refresh();
    } catch (error) {
      setFormError(mapAuthError(error));
      setLoading(false);
    }
  }

  if (status === "checking") {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-line bg-panel/70 p-6 text-sm text-ink-muted">
        <Spinner label="Checking your reset link" />
        Checking your reset link…
      </div>
    );
  }

  if (status === "invalid") {
    return (
      <div className="rounded-xl border border-line bg-panel/70 p-6">
        <h2 className="text-lg font-semibold tracking-tight text-ink">
          This reset link is invalid or expired
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          Reset links can only be used once and expire after a short time. Request a new link and
          open it in the same browser.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/auth/forgot-password" className={buttonClass({})}>
            Request a new link
          </Link>
          <Link href="/auth/login" className={buttonClass({ variant: "secondary" })}>
            Back to sign in
          </Link>
        </div>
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

      <Field
        label="New password"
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
            placeholder="New password"
            className="pr-11"
            value={values.password}
            onChange={update("password")}
            aria-invalid={errors.password ? "true" : undefined}
            aria-describedby={errors.password ? "password-error" : "password-hint"}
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

      <Field label="Confirm new password" htmlFor="confirmPassword" error={errors.confirmPassword}>
        <Input
          id="confirmPassword"
          name="confirmPassword"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="Repeat the new password"
          value={values.confirmPassword}
          onChange={update("confirmPassword")}
          aria-invalid={errors.confirmPassword ? "true" : undefined}
          aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined}
          disabled={loading}
          required
        />
      </Field>

      <Button type="submit" loading={loading} className="w-full" size="lg">
        {loading ? "Updating password…" : "Update password"}
      </Button>
    </form>
  );
}
