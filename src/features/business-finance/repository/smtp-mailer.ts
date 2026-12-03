import "server-only";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import { ReportExportError, type ReportEmailMessage } from "../types/finance";

export function getAppBaseUrl(): string {
  const configured =
    process.env.AUTH_URL?.trim() ||
    process.env.NEXT_PUBLIC_APP_URL?.trim() ||
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  if (!configured) return "http://localhost:3000";
  const normalized = /^https?:\/\//i.test(configured)
    ? configured
    : `https://${configured}`;
  return normalized.replace(/\/+$/, "");
}

function extractAddressDomain(address: string, fallbackHost: string): string {
  const match = address.match(/@([A-Za-z0-9.-]+)/);
  return match?.[1]?.toLowerCase() || fallbackHost;
}

function extractBareEmail(from: string): string {
  const angleMatch = from.match(/<([^>]+)>/);
  return (angleMatch?.[1] ?? from).trim();
}

interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

function readSmtpConfig(): SmtpConfig {
  const host =
    process.env.SMTP_HOST?.trim() ||
    process.env.MAIL_HOST?.trim() ||
    "smtp.purelymail.com";
  const rawPort =
    process.env.SMTP_PORT?.trim() ||
    process.env.MAIL_PORT?.trim() ||
    "465";
  const port = Number(rawPort);
  const user =
    process.env.SMTP_USER?.trim() ||
    process.env.MAIL_USERNAME?.trim() ||
    "";
  const pass = process.env.SMTP_PASS ?? process.env.MAIL_PASSWORD ?? "";
  const mailFromAddress = process.env.MAIL_FROM_ADDRESS?.trim();
  const mailFromName = process.env.MAIL_FROM_NAME?.trim() || "Onyxa";
  const from =
    process.env.SMTP_FROM?.trim() ||
    (mailFromAddress ? `${mailFromName} <${mailFromAddress}>` : "") ||
    (user ? `Onyxa Laporan <${user}>` : "");

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ReportExportError("Konfigurasi SMTP_PORT tidak valid.");
  }
  if (!user || !pass || !from) {
    throw new ReportExportError(
      "Konfigurasi email SMTP belum lengkap di server (SMTP_USER / SMTP_PASS).",
    );
  }

  return { host, port, user, pass, from };
}

function describeSmtpFailure(error: unknown): string {
  const details =
    typeof error === "object" && error !== null
      ? (error as {
          code?: unknown;
          responseCode?: unknown;
          command?: unknown;
          message?: unknown;
          response?: unknown;
        })
      : {};

  const code = typeof details.code === "string" ? details.code : "UNKNOWN";
  const responseCode =
    typeof details.responseCode === "number" ? details.responseCode : undefined;
  const command = typeof details.command === "string" ? details.command : undefined;
  const message =
    typeof details.message === "string" ? details.message : "Unknown SMTP error";

  console.error("[finance-mailer] SMTP send failed:", {
    code,
    responseCode,
    command,
    message,
  });

  if (code === "EAUTH" || responseCode === 535) {
    return "Autentikasi SMTP gagal. Periksa SMTP_USER dan SMTP_PASS (gunakan App Password jika 2FA aktif).";
  }
  if (
    code === "ECONNECTION" ||
    code === "ETIMEDOUT" ||
    code === "ESOCKET" ||
    code === "ENOTFOUND" ||
    code === "ECONNREFUSED"
  ) {
    return "Gagal terhubung ke server SMTP. Periksa SMTP_HOST (gunakan smtp.purelymail.com) dan coba port 587 jika port 465 diblokir.";
  }
  if (code === "EENVELOPE" || responseCode === 550 || responseCode === 553 || responseCode === 554) {
    return "Alamat pengirim (SMTP_FROM) atau tujuan ditolak oleh server SMTP. Pastikan SMTP_FROM sesuai akun pengirim.";
  }
  return "Email laporan belum berhasil dikirim. Cek log terminal server (`pnpm dev`) untuk detail error SMTP.";
}

export async function sendSmtpReportEmail(message: ReportEmailMessage): Promise<void> {
  const config = readSmtpConfig();
  const transporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  const senderAddress = extractBareEmail(config.from);
  const senderDomain = extractAddressDomain(senderAddress, config.host);
  const messageId = `<${randomUUID()}@${senderDomain}>`;

  try {
    await transporter.sendMail({
      from: config.from,
      replyTo: config.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      messageId,
      headers: {
        "X-Entity-Ref-ID": randomUUID(),
      },
      attachments: message.attachments?.map((item) => ({
        filename: item.filename,
        content: item.content,
        contentType: item.contentType,
      })),
    });
  } catch (error) {
    throw new ReportExportError(describeSmtpFailure(error));
  }
}
