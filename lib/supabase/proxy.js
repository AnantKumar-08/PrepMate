import { createServerClient } from "@supabase/ssr";
import { NextResponse } from "next/server";
import { getSupabaseConfig } from "@/lib/supabase/env";

const GUEST_ONLY_PATHS = new Set(["/auth/login", "/auth/signup", "/auth/forgot-password"]);

function isPublicPath(pathname) {
  return pathname === "/" || pathname.startsWith("/auth/");
}

function withCookies(target, source) {
  source.cookies.getAll().forEach((cookie) => target.cookies.set(cookie));
  return target;
}

/**
 * Refresh the Supabase session on every matched request and protect app
 * routes. Must call getClaims() right after creating the client.
 */
export async function updateSession(request) {
  const { url, key, configured } = getSupabaseConfig();
  let response = NextResponse.next({ request });

  // Without configuration nothing can be authenticated. Pages show a setup
  // notice. This keeps the landing page and build usable before setup.
  if (!configured) return response;

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        if (headers && typeof headers === "object") {
          Object.entries(headers).forEach(([headerName, headerValue]) =>
            response.headers.set(headerName, headerValue),
          );
        }
      },
    },
  });

  let claims = null;
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (!error) claims = data?.claims ?? null;
  } catch {
    claims = null;
  }

  const { pathname, search } = request.nextUrl;

  if (!claims && !isPublicPath(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/auth/login";
    redirectUrl.search = "";
    if (pathname !== "/dashboard") {
      redirectUrl.searchParams.set("next", `${pathname}${search}`);
    }
    return withCookies(NextResponse.redirect(redirectUrl), response);
  }

  if (claims && GUEST_ONLY_PATHS.has(pathname)) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/dashboard";
    redirectUrl.search = "";
    return withCookies(NextResponse.redirect(redirectUrl), response);
  }

  return response;
}
