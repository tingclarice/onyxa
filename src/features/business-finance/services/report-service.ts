import { buildPeriodDashboard, businessDate } from "../core/finance-rules";
import {
  buildFinanceReportCsv,
  buildFinanceReportEmail,
  buildReportFilename,
} from "../core/report-export-rules";
import {
  findFinanceReportContext,
  listPeriodPurchaseDetails,
  listPeriodPurchases,
  listPeriodSettlementDetails,
} from "../repository/finance-repository";
import { getAppBaseUrl, sendSmtpReportEmail } from "../repository/smtp-mailer";
import {
  ReportExportError,
  reportPeriodSchema,
  sendReportEmailSchema,
  type DashboardPeriod,
  type SendReportEmailInput,
} from "../types/finance";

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
  const filename = buildReportFilename(context.businessName, period);

  return {
    context,
    dashboard,
    settlements,
    purchaseDetails,
    exportedDate,
    filename,
  };
}

export async function exportPeriodReportCsv(
  businessId: string,
  userId: string,
  input: DashboardPeriod,
  now = new Date(),
) {
  const parsed = reportPeriodSchema.safeParse(input);
  if (!parsed.success) {
    throw new ReportExportError(
      parsed.error.issues[0]?.message ?? "Periode laporan tidak valid.",
    );
  }

  const report = await loadOwnerReportData(businessId, userId, parsed.data, now);
  const csv = buildFinanceReportCsv({
    businessName: report.context.businessName,
    period: parsed.data,
    exportedDate: report.exportedDate,
    dashboard: report.dashboard,
    settlements: report.settlements,
    purchases: report.purchaseDetails,
  });

  return { filename: report.filename, csv };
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
  const report = await loadOwnerReportData(businessId, userId, period, now);
  const dashboardUrl = `${getAppBaseUrl()}/beranda?start=${encodeURIComponent(period.start)}&end=${encodeURIComponent(period.end)}`;

  const email = buildFinanceReportEmail({
    businessName: report.context.businessName,
    period,
    exportedDate: report.exportedDate,
    dashboard: report.dashboard,
    settlements: report.settlements,
    purchases: report.purchaseDetails,
    senderName: report.context.userName,
    dashboardUrl,
    note: parsed.data.note,
    includeCsv: parsed.data.includeCsv,
  });

  const csv = parsed.data.includeCsv
    ? buildFinanceReportCsv({
        businessName: report.context.businessName,
        period,
        exportedDate: report.exportedDate,
        dashboard: report.dashboard,
        settlements: report.settlements,
        purchases: report.purchaseDetails,
      })
    : null;

  await sendSmtpReportEmail({
    to: parsed.data.recipientEmail,
    subject: email.subject,
    html: email.html,
    text: email.text,
    attachments: csv
      ? [
          {
            filename: report.filename,
            content: csv,
            contentType: "text/csv; charset=utf-8",
          },
        ]
      : undefined,
  });

  return {
    recipientEmail: parsed.data.recipientEmail,
    filename: report.filename,
  };
}
