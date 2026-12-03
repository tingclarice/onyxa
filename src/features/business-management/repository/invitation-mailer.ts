import "server-only";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";

export interface InvitationEmailPayload {
  recipientEmail: string;
  businessName: string;
  inviterLabel: string;
  expiresAt: Date;
}

export type InvitationEmailResult =
  | { sent: true }
  | { sent: false; reason: string };

function getAppBaseUrl(): string {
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

function readSmtpConfig() {
  const host =
    process.env.SMTP_HOST?.trim() ||
    process.env.MAIL_HOST?.trim() ||
    "smtp.purelymail.com";
  const port = Number(
    process.env.SMTP_PORT?.trim() || process.env.MAIL_PORT?.trim() || "465",
  );
  const user =
    process.env.SMTP_USER?.trim() || process.env.MAIL_USERNAME?.trim() || "";
  const pass = process.env.SMTP_PASS ?? process.env.MAIL_PASSWORD ?? "";
  const mailFromAddress = process.env.MAIL_FROM_ADDRESS?.trim();
  const mailFromName = process.env.MAIL_FROM_NAME?.trim() || "Onyxa";
  const from =
    process.env.SMTP_FROM?.trim() ||
    (mailFromAddress ? `${mailFromName} <${mailFromAddress}>` : "") ||
    (user ? `Onyxa <${user}>` : "");

  if (!user || !pass || !from || !Number.isInteger(port) || port < 1 || port > 65535) {
    return null;
  }
  return { host, port, user, pass, from };
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function sendInvitationEmail(
  payload: InvitationEmailPayload,
): Promise<InvitationEmailResult> {
  const config = readSmtpConfig();
  if (!config) {
    return { sent: false, reason: "SMTP belum dikonfigurasi." };
  }

  const baseUrl = getAppBaseUrl();
  const inboxUrl = `${baseUrl}/inbox`;
  const registerUrl = `${baseUrl}/daftar`;
  const expiresLabel = new Intl.DateTimeFormat("id-ID", {
    dateStyle: "long",
    timeZone: "Asia/Jakarta",
  }).format(payload.expiresAt);

  const safeBusiness = escapeHtml(payload.businessName);
  const safeInviter = escapeHtml(payload.inviterLabel);

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; color: #111111;">
      <h2 style="margin: 0 0 12px; font-size: 20px;">Undangan Bergabung ke ${safeBusiness}</h2>
      <p style="margin: 0 0 16px; line-height: 1.6; color: #3f3f46;">
        Halo, <strong>${safeInviter}</strong> mengundang Anda untuk bergabung sebagai staf di <strong>${safeBusiness}</strong> pada aplikasi <strong>Onyxa</strong>.
      </p>
      <p style="margin: 0 0 20px;">
        <a href="${inboxUrl}" style="display: inline-block; background: #059669; color: #ffffff; text-decoration: none; font-weight: 600; padding: 12px 20px; border-radius: 8px;">
          Buka Inbox Undangan
        </a>
      </p>
      <p style="margin: 0 0 12px; font-size: 13px; line-height: 1.6; color: #52525b;">
        Belum punya akun Onyxa? Daftar terlebih dahulu menggunakan alamat email ini di
        <a href="${registerUrl}" style="color: #059669;">${registerUrl}</a>, lalu buka halaman <strong>Inbox</strong> untuk menerima undangan.
      </p>
      <p style="margin: 16px 0 0; font-size: 12px; color: #71717a;">
        Undangan ini berlaku hingga ${expiresLabel}. Jika Anda tidak mengenal pengirim ini, abaikan saja email ini.
      </p>
    </div>
  `;

  const text = [
    `Undangan Bergabung ke ${payload.businessName}`,
    "",
    `${payload.inviterLabel} mengundang Anda bergabung sebagai staf di ${payload.businessName} pada Onyxa.`,
    `Buka Inbox Undangan: ${inboxUrl}`,
    `Belum punya akun? Daftar dengan email ini di: ${registerUrl}`,
    "",
    `Undangan berlaku hingga ${expiresLabel}.`,
  ].join("\n");

  const bareFrom = (config.from.match(/<([^>]+)>/)?.[1] ?? config.from).trim();
  const domain = bareFrom.match(/@([A-Za-z0-9.-]+)/)?.[1]?.toLowerCase() || config.host;

  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth: { user: config.user, pass: config.pass },
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 15_000,
    });

    await transporter.sendMail({
      from: config.from,
      to: payload.recipientEmail,
      subject: `Undangan bergabung ke ${payload.businessName} di Onyxa`,
      text,
      html,
      messageId: `<${randomUUID()}@${domain}>`,
    });
    return { sent: true };
  } catch (error) {
    console.error("[invitation-mailer] failed to send invitation email", error);
    return { sent: false, reason: "Gagal mengirim email lewat SMTP." };
  }
}
