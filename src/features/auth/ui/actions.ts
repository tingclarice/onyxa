"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { ACTIVE_BUSINESS_COOKIE } from "@/lib/session-cookies";
import { createAuthSchema, type AuthResult } from "../types/auth";
import { syncUserProfile } from "../services/account-service";
import { createClient } from "@/lib/supabase/server";
import { toAuthErrorResult } from "./auth-error-messages";

const SUCCESS: AuthResult = {
  status: "authenticated",
  message: "Anda berhasil masuk.",
};

export async function loginAction(input: unknown): Promise<AuthResult> {
  try {
    const credentials = createAuthSchema("login").parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.auth.signInWithPassword({
      email: credentials.email,
      password: credentials.password,
    });

    if (error || !data.user) {
      throw error ?? new Error("invalid_credentials");
    }

    // Ensure matching public.User record exists
    await syncUserProfile({
      id: data.user.id,
      email: data.user.email ?? credentials.email,
      name:
        (data.user.user_metadata?.name as string | undefined) ??
        (data.user.user_metadata?.full_name as string | undefined),
    });
  } catch (error) {
    return toAuthErrorResult(error);
  }

  await forgetPreviouslySelectedBusiness();
  return SUCCESS;
}

export async function signupAction(input: unknown): Promise<AuthResult> {
  try {
    const credentials = createAuthSchema("signup").parse(input);
    const supabase = await createClient();

    const { data, error } = await supabase.auth.signUp({
      email: credentials.email,
      password: credentials.password,
      options: {
        data: {
          name: credentials.name,
        },
      },
    });

    if (error) {
      throw error;
    }

    if (!data.user) {
      throw new Error("auth_unavailable");
    }

    await syncUserProfile({
      id: data.user.id,
      email: credentials.email,
      name: credentials.name ?? "User",
    });

    if (!data.session) {
      return {
        status: "authenticated",
        message:
          "Pendaftaran berhasil. Silakan cek email Anda untuk konfirmasi.",
      };
    }
  } catch (error) {
    return toAuthErrorResult(error);
  }

  await forgetPreviouslySelectedBusiness();
  return SUCCESS;
}

export async function signOutAction(): Promise<AuthResult> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
  } catch (error) {
    return toAuthErrorResult(error);
  }

  await forgetPreviouslySelectedBusiness();
  redirect("/masuk");
}

/** A new login must not reuse the business picked by a previous account. */
async function forgetPreviouslySelectedBusiness() {
  (await cookies()).delete(ACTIVE_BUSINESS_COOKIE);
  revalidatePath("/", "layout");
}
