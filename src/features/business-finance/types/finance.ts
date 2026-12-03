import { z } from "zod";

const amount = z
  .number()
  .finite()
  .nonnegative()
  .max(999_999_999_999)
  .multipleOf(0.01);
export const settlementSchema = z
  .object({
    id: z.uuid(),
    date: z.iso.date(),
    cash: amount,
    qris: amount,
  })
  .refine(
    (row) => row.cash > 0 || row.qris > 0,
    "Isi setidaknya satu nominal setoran.",
  );

export type SettlementInput = z.infer<typeof settlementSchema>;

export type Settlement = { date: string; cash: number; qris: number };
export interface HistoryEntry extends Settlement {
  id: string;
  member: string;
}
export interface Purchase {
  date: string;
  total: number;
  lines: {
    itemId: string | null;
    name: string;
    category: string | null;
    quantity: number;
    unit: string;
    amount: number;
  }[];
}
export interface Ranking {
  name: string;
  key: string;
  quantities: [string, number][];
  amount: number;
  interval: number | null;
  status: "Cepat" | "Lambat" | "Belum cukup data";
}

export type DashboardPeriod = { start: string; end: string };

export type DashboardFilter = {
  start?: string | string[];
  end?: string | string[];
};
const calendarDate = z.iso.date().refine((date) => !date.startsWith("0000"));
export const dashboardPeriodSchema = z.object({
  start: calendarDate,
  end: calendarDate,
});
export const exportFormatSchema = z.enum(["xlsx", "pdf"]);
export type ExportFormat = z.infer<typeof exportFormatSchema>;
export const emailAttachmentFormatSchema = z.enum(["none", "xlsx", "pdf"]);
export type EmailAttachmentFormat = z.infer<typeof emailAttachmentFormatSchema>;

export const reportPeriodSchema = dashboardPeriodSchema.refine(
  (period) => period.start <= period.end,
  "Tanggal akhir harus sama dengan atau setelah tanggal awal.",
);
export const exportReportFileSchema = z
  .object({
    start: calendarDate,
    end: calendarDate,
    format: exportFormatSchema,
  })
  .refine(
    (input) => input.start <= input.end,
    "Tanggal akhir harus sama dengan atau setelah tanggal awal.",
  );
export type ExportReportFileInput = z.infer<typeof exportReportFileSchema>;

export const sendReportEmailSchema = z.object({
  recipientEmail: z
    .string()
    .trim()
    .toLowerCase()
    .email("Masukkan alamat email tujuan yang valid.")
    .max(254, "Alamat email maksimal 254 karakter."),
  start: calendarDate,
  end: calendarDate,
  note: z
    .string()
    .trim()
    .max(500, "Catatan maksimal 500 karakter.")
    .optional()
    .default(""),
  attachmentFormat: emailAttachmentFormatSchema.default("xlsx"),
}).refine(
  (input) => input.start <= input.end,
  "Tanggal akhir harus sama dengan atau setelah tanggal awal.",
);
export type SendReportEmailInput = z.infer<typeof sendReportEmailSchema>;
export type ChartInterval = "day" | "month" | "year";

export interface FinanceDashboard {
  income: number;
  expense: number;
  balance: number;
  average: number | null;
  depositDays: number;
  chartInterval: ChartInterval;
  cashFlow: { date: string; income: number; expense: number }[];
  channels: { name: string; value: number }[];
  categories: { name: string; value: number }[];
  ranking: Ranking[];
}
export interface ReportSettlementDetail extends Settlement {
  member: string;
}
export interface ReportPurchaseDetail {
  date: string;
  supplierName: string;
  total: number;
  itemsSummary: string;
}
export interface ReportEmailAttachment {
  filename: string;
  content: Buffer | string;
  contentType: string;
}
export interface ReportEmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: ReportEmailAttachment[];
}
export class SettlementError extends Error {}
export class ReportExportError extends Error {}
