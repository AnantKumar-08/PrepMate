"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, getClaims } from "@/lib/supabase/server";
import { profileSchema } from "@/lib/validation/profile";
import { fieldErrors } from "@/lib/validation/helpers";

/**
 * Save the signed-in user's study profile.
 * Re-validates everything on the server; the user id comes from verified
 * claims, never from the client payload.
 */
export async function saveProfile(input, options = {}) {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Check the highlighted fields.",
      errors: fieldErrors(parsed.error),
    };
  }

  const supabase = await createClient();
  if (!supabase) {
    return {
      ok: false,
      message: "Supabase is not configured. Add your keys to .env.local and restart the server.",
    };
  }

  const claims = await getClaims(supabase);
  const userId = claims?.sub;
  if (!userId) {
    return { ok: false, message: "Your session has expired. Sign in again." };
  }

  const data = parsed.data;
  const payload = {
    id: userId,
    full_name: data.full_name,
    education_level: data.education_level || null,
    academic_year: data.academic_year || null,
    target_exam: data.target_exam || null,
    target_exam_date: data.target_exam_date || null,
    subjects: data.subjects,
    daily_study_hours: data.daily_study_hours,
    weekly_study_days: data.weekly_study_days,
    preferred_study_schedule: data.preferred_study_schedule || null,
    preparation_level: data.preparation_level || null,
    onboarding_completed: true,
  };

  const { error } = await supabase.from("profiles").upsert(payload, { onConflict: "id" });
  if (error) {
    // Log codes and messages only, never secrets.
    console.error("[profile] save failed:", error.code, error.message);
    return {
      ok: false,
      message: "Could not save your profile. Check that the SQL migrations have been run, then try again.",
    };
  }

  revalidatePath("/dashboard");
  revalidatePath("/settings");

  if (options.onboarding) {
    redirect("/dashboard");
  }

  return { ok: true, message: "Profile saved." };
}
