import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getUserById, syncUserProfile } from "../services/account-service";
import type { AuthUser } from "../types/auth";

/** The logged-in user, read fresh from the database. Null when logged out. */
export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) return null;

  const userId = z.uuid().safeParse(user.id);
  if (!userId.success) return null;

  const dbUser = await getUserById(userId.data);
  if (dbUser) return dbUser;

  // Auto-sync user profile to database if row does not exist yet
  return syncUserProfile({
    id: user.id,
    email: user.email ?? "",
    name:
      (user.user_metadata?.name as string | undefined) ??
      (user.user_metadata?.full_name as string | undefined),
  });
});

/** Use in every protected Server Function. Redirects to login when logged out. */
export async function requireUser(): Promise<AuthUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/masuk");
  return user;
}
