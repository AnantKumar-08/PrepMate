import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/utils";

/**
 * Auth callback for email confirmation and password recovery links.
 * Supports the PKCE `code` flow and the `token_hash` + `type` flow.
 */
export async function GET(request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const next = safeNextPath(searchParams.get("next"), "/dashboard");

  if (!code && !tokenHash) {
    return NextResponse.redirect(new URL("/auth/login?error=missing_code", origin));
  }

  const supabase = await createClient();
  if (!supabase) {
    return NextResponse.redirect(new URL("/auth/login?error=not_configured", origin));
  }

  let error = null;
  if (code) {
    const result = await supabase.auth.exchangeCodeForSession(code);
    error = result.error;
  } else {
    const result = await supabase.auth.verifyOtp({
      type: type || "email",
      token_hash: tokenHash,
    });
    error = result.error;
  }

  if (error) {
    // Log the code/message only. Never log tokens or cookies.
    console.error("[auth/callback] verification failed:", error.code || error.message);
    return NextResponse.redirect(new URL("/auth/login?error=link_invalid", origin));
  }

  return NextResponse.redirect(new URL(next, origin));
}
