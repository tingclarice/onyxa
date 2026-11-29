import "server-only";
import { AuthApiError } from "@supabase/supabase-js";
import { z } from "zod";
import { AccountExistsError, type AuthResult } from "../types/auth";

/**
 * Turns any error from login/signup/logout into a safe message for the form.
 * Unknown errors never reveal their details (they may contain secrets).
 */
export function toAuthErrorResult(error: unknown): AuthResult {
  if (error instanceof z.ZodError)
    return {
      status: "error",
      code: "validation_failed",
      message: error.issues[0]?.message ?? "Periksa data formulir.",
    };

  if (error instanceof AccountExistsError)
    return {
      status: "error",
      code: "account_exists",
      message: "Email ini sudah terdaftar. Silakan masuk.",
    };

  if (error instanceof AuthApiError) {
    const msg = error.message.toLowerCase();
    if (
      error.code === "invalid_credentials" ||
      msg.includes("invalid login credentials") ||
      error.status === 400
    ) {
      return {
        status: "error",
        code: "invalid_credentials",
        message: "Email atau kata sandi salah. Silakan coba lagi.",
      };
    }
    if (
      error.code === "user_already_exists" ||
      msg.includes("already registered") ||
      error.status === 422
    ) {
      return {
        status: "error",
        code: "account_exists",
        message: "Email ini sudah terdaftar. Silakan masuk.",
      };
    }
    if (error.code === "over_email_send_rate_limit") {
      return {
        status: "error",
        code: "auth_unavailable",
        message: "Terlalu banyak permintaan. Silakan tunggu beberapa saat.",
      };
    }
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "message" in error &&
    typeof (error as { message: unknown }).message === "string"
  ) {
    const msg = (error as { message: string }).message.toLowerCase();
    if (
      msg.includes("invalid login credentials") ||
      msg.includes("invalid_credentials")
    ) {
      return {
        status: "error",
        code: "invalid_credentials",
        message: "Email atau kata sandi salah. Silakan coba lagi.",
      };
    }
    if (
      msg.includes("user already registered") ||
      msg.includes("already exists")
    ) {
      return {
        status: "error",
        code: "account_exists",
        message: "Email ini sudah terdaftar. Silakan masuk.",
      };
    }
  }

  console.error("[auth] account request could not be completed", error);
  return {
    status: "error",
    code: "auth_unavailable",
    message: "Layanan autentikasi belum tersedia. Silakan coba lagi.",
  };
}
