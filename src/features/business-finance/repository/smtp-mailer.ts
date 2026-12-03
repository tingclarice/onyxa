import "server-only";
import nodemailer from "nodemailer";
import { ReportExportError, type ReportEmailMessage } from "../types/finance";

interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

function readSmtpConfig(): SmtpConfig {
  const host = process.env.SMTP_HOST?.trim() || "smtp.purelymail.com";
  const rawPort = process.env.SMTP_PORT?.trim() || "465";
  const port = Number(rawPort);
  const user = process.env.SMTP_USER?.trim() ?? "";
  const pass = process.env.SMTP_PASS ?? "";
  const from = process.env.SMTP_FROM?.trim() || (user ? `Onyxa Laporan <${user}>` : "");

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new ReportExportError("Konfigurasi SMTP_PORT tidak valid.");
  }
  if (!user || !pass || !from) {
    throw new ReportExportError(
      "Konfigurasi email Purelymail belum lengkap di server (SMTP_USER / SMTP_PASS).",
    );
  }

  return { host, port, user, pass, from };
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

  try {
    await transporter.sendMail({
      from: config.from,
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      attachments: message.attachments?.map((item) => ({
        filename: item.filename,
        content: item.content,
        contentType: item.contentType,
      })),
    });
  } catch (error) {
    const code =
      typeof error === "object" && error !== null && "code" in error
        ? String((error as { code?: unknown }).code)
        : "UNKNOWN";
    console.error("[finance-mailer] SMTP send failed:", code);
    throw new ReportExportError(
      "Email laporan belum berhasil dikirim melalui Purelymail. Periksa konfigurasi SMTP dan alamat email tujuan.",
    );
  }
}
