import { buildPeriodDashboard, businessDate } from "../core/finance-rules";
import {
  buildFinanceReportEmail,
  buildReportFilename,
  type ReportExportBuildInput,
} from "../core/report-export-rules";
import {
  findFinanceReportContext,
  listPeriodPurchaseDetails,
  listPeriodPurchases,
  listPeriodSettlementDetails,
} from "../repository/finance-repository";
import {
  buildFinanceReportExcel,
  buildFinanceReportPdf,
} from "../repository/report-document-builder";
import { getAppBaseUrl, sendSmtpReportEmail } from "../repository/smtp-mailer";
import {
  ReportExportError,
  exportReportFileSchema,
  sendReportEmailSchema,
  type DashboardPeriod,
  type ExportFormat,
  type ExportReportFileInput,
  type SendReportEmailInput,
} from "../types/finance";

const MIME_BY_FORMAT: Record<ExportFormat, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
};

async function loadOwnerReportData(
  businessId: string,
  userId: string,
  period: DashboardPeriod,
  now: Date,
) {
  const context = await findFinanceReportContext(businessId, userId);
  if (context?.role !== "OWNER") {
    throw new ReportExportError("Laporan hanya tersedia untuk Owner.");
  }

  const [settlements, purchases, purchaseDetails] = await Promise.all([
    listPeriodSettlementDetails(businessId, period.start, period.end),
    listPeriodPurchases(businessId, period.start, period.end),
    listPeriodPurchaseDetails(businessId, period.start, period.end),
  ]);

  const dashboard = buildPeriodDashboard(period, settlements, purchases);
  const exportedDate = businessDate(now);
  const exportInput: ReportExportBuildInput = {
    businessName: context.businessName,
    period,
    exportedDate,
    dashboard,
    settlements,
    purchases: purchaseDetails,
  };

  return { context, exportInput };
}

async function generateReportBuffer(
  format: ExportFormat,
  exportInput: ReportExportBuildInput,
): Promise<Buffer> {
  return format === "xlsx"
    ? buildFinanceReportExcel(exportInput)
    : buildFinanceReportPdf(exportInput);
}

export async function exportPeriodReportFile(
  businessId: string,
  userId: string,
  input: ExportReportFileInput,
  now = new Date(),
) {
  const parsed = exportReportFileSchema.safeParse(input);
  if (!parsed.success) {
    throw new ReportExportError(
      parsed.error.issues[0]?.message ?? "Permintaan ekspor laporan tidak valid.",
    );
  }

  const period = { start: parsed.data.start, end: parsed.data.end };
  const { context, exportInput } = await loadOwnerReportData(
    businessId,
    userId,
    period,
    now,
  );
  const buffer = await generateReportBuffer(parsed.data.format, exportInput);
  const filename = buildReportFilename(context.businessName, period, parsed.data.format);

  return {
    filename,
    mimeType: MIME_BY_FORMAT[parsed.data.format],
    base64: buffer.toString("base64"),
  };
}

export async function sendPeriodReportEmail(
  businessId: string,
  userId: string,
  input: SendReportEmailInput,
  now = new Date(),
) {
  const parsed = sendReportEmailSchema.safeParse(input);
  if (!parsed.success) {
    throw new ReportExportError(
      parsed.error.issues[0]?.message ?? "Data pengiriman laporan tidak valid.",
    );
  }

  const period = { start: parsed.data.start, end: parsed.data.end };
  const { context, exportInput } = await loadOwnerReportData(
    businessId,
    userId,
    period,
    now,
  );
  const dashboardUrl = `${getAppBaseUrl()}/beranda?start=${encodeURIComponent(period.start)}&end=${encodeURIComponent(period.end)}`;

  const email = buildFinanceReportEmail({
    ...exportInput,
    senderName: context.userName,
    dashboardUrl,
    note: parsed.data.note,
    attachmentFormat: parsed.data.attachmentFormat,
  });

  const attachmentFormat = parsed.data.attachmentFormat;
  const attachment =
    attachmentFormat === "none"
      ? undefined
      : {
          filename: buildReportFilename(context.businessName, period, attachmentFormat),
          content: await generateReportBuffer(attachmentFormat, exportInput),
          contentType: MIME_BY_FORMAT[attachmentFormat],
        };

  await sendSmtpReportEmail({
    to: parsed.data.recipientEmail,
    subject: email.subject,
    html: email.html,
    text: email.text,
    attachments: attachment ? [attachment] : undefined,
  });

  return {
    recipientEmail: parsed.data.recipientEmail,
    filename: attachment?.filename ?? null,
  };
}
