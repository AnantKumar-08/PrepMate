/**
 * Friendly messages for common Supabase Auth errors.
 * Falls back to the provider message so unexpected errors stay visible.
 */
export function mapAuthError(error) {
  const raw = (error?.message ?? "").trim();
  const code = error?.code ?? "";
  const lower = raw.toLowerCase();

  if (code === "invalid_credentials" || lower.includes("invalid login credentials")) {
    return "Email or password is incorrect.";
  }
  if (code === "email_not_confirmed" || lower.includes("email not confirmed")) {
    return "Confirm your email first. Open the link we sent you.";
  }
  if (code === "user_already_exists" || lower.includes("already registered")) {
    return "An account with this email already exists. Try signing in.";
  }
  if (code === "weak_password" || lower.includes("password should be") || lower.includes("password is known to be weak")) {
    return "Choose a stronger password. Use at least 8 characters.";
  }
  if (code === "over_email_send_rate_limit" || code === "over_request_rate_limit" || lower.includes("rate limit")) {
    return "Too many attempts. Wait a few minutes and try again.";
  }
  if (code === "same_password" || lower.includes("should be different from the old password")) {
    return "Choose a password that is different from your current one.";
  }
  if (lower.includes("failed to fetch") || lower.includes("network")) {
    return "Could not reach the authentication service. Check your connection and try again.";
  }
  if (code === "email_address_invalid" || lower.includes("unable to validate email")) {
    return "Enter a valid email address with a real domain.";
  }
  if (code === "signup_disabled") {
    return "New sign-ups are turned off for this project. Contact the app owner.";
  }
  return raw || "Something went wrong. Try again.";
}
