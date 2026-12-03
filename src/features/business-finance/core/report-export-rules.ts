import type {
  DashboardPeriod,
  EmailAttachmentFormat,
  ExportFormat,
  FinanceDashboard,
  ReportPurchaseDetail,
  ReportSettlementDetail,
} from "../types/finance";

const idrFormatter = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

const numberFormatter = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 3,
});

const periodFormatter = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function formatReportIdr(amount: number): string {
  return idrFormatter.format(amount).replace(/\u00a0/g, "");
}

export function formatReportNumber(value: number): string {
  return numberFormatter.format(value);
}

export function formatReportPeriodLabel(period: DashboardPeriod): string {
  return periodFormatter.formatRange(new Date(period.start), new Date(period.end));
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildReportFilename(
  businessName: string,
  period: DashboardPeriod,
  format: ExportFormat,
): string {
  const slug = businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const prefix = slug || "usaha";
  return `laporan-keuangan-${prefix}-${period.start}-sd-${period.end}.${format}`;
}

export interface ReportExportBuildInput {
  businessName: string;
  period: DashboardPeriod;
  exportedDate: string;
  dashboard: FinanceDashboard;
  settlements: ReportSettlementDetail[];
  purchases: ReportPurchaseDetail[];
}

export interface ReportEmailBuildInput extends ReportExportBuildInput {
  senderName: string;
  dashboardUrl: string;
  note?: string;
  attachmentFormat: EmailAttachmentFormat;
}

function getMovementBadgeStyle(status: FinanceDashboard["ranking"][number]["status"]) {
  if (status === "Cepat") {
    return "background:#ecfdf5;color:#047857;border:1px solid #a7f3d0;";
  }
  if (status === "Lambat") {
    return "background:#fef3c7;color:#b45309;border:1px solid #fde68a;";
  }
  return "background:#f4f4f5;color:#71717a;border:1px solid #e4e4e7;";
}

function describeAttachment(format: EmailAttachmentFormat): { html: string; text: string } {
  if (format === "xlsx") {
    return {
      html: "File Excel (.xlsx) terlampir berisi ringkasan, arus kas, rincian setoran, daftar nota pengeluaran, dan pergerakan barang.",
      text: "File Excel (.xlsx) rincian lengkap terlampir bersama email ini.",
    };
  }
  if (format === "pdf") {
    return {
      html: "File PDF (.pdf) terlampir berisi ringkasan laporan dan rincian transaksi siap cetak.",
      text: "File PDF (.pdf) laporan siap cetak terlampir bersama email ini.",
    };
  }
  return {
    html: "Email ini berisi ringkasan laporan keuangan periode terkait tanpa lampiran file.",
    text: "Dikirim tanpa lampiran file.",
  };
}

export function buildFinanceReportEmail(input: ReportEmailBuildInput) {
  const {
    businessName,
    period,
    exportedDate,
    dashboard,
    settlements,
    purchases,
    senderName,
    dashboardUrl,
    note,
    attachmentFormat,
  } = input;

  const periodLabel = formatReportPeriodLabel(period);
  const subject = `Laporan Keuangan ${businessName} — ${periodLabel}`;
  const cashTotal = dashboard.channels.find((c) => c.name === "Cash")?.value ?? 0;
  const qrisTotal = dashboard.channels.find((c) => c.name === "QRIS")?.value ?? 0;
  const averageText = dashboard.average === null ? "—" : formatReportIdr(dashboard.average);
  const topRanking = dashboard.ranking.slice(0, 10);
  const totalCategorySpend = dashboard.categories.reduce((sum, cat) => sum + cat.value, 0);
  const attachmentNote = describeAttachment(attachmentFormat);

  const categoryRowsHtml = dashboard.categories.length
    ? dashboard.categories
        .map((cat) => {
          const share = totalCategorySpend > 0 ? Math.round((cat.value / totalCategorySpend) * 100) : 0;
          return `
            <tr>
              <td style="padding:10px 14px;border-top:1px solid #e4e4e7;color:#111111;">${escapeHtml(cat.name)}</td>
              <td style="padding:10px 14px;border-top:1px solid #e4e4e7;text-align:right;color:#71717a;font-variant-numeric:tabular-nums;">${share}%</td>
              <td style="padding:10px 14px;border-top:1px solid #e4e4e7;text-align:right;font-weight:600;color:#111111;font-variant-numeric:tabular-nums;">${escapeHtml(formatReportIdr(cat.value))}</td>
            </tr>`;
        })
        .join("")
    : `<tr><td colspan="3" style="padding:12px 14px;border-top:1px solid #e4e4e7;color:#71717a;">Belum ada pengeluaran pada periode ini.</td></tr>`;

  const rankingRowsHtml = topRanking.length
    ? topRanking
        .map(
          (item) => `
            <tr>
              <td style="padding:10px 14px;border-top:1px solid #e4e4e7;font-weight:500;color:#111111;">${escapeHtml(item.name)}</td>
              <td style="padding:10px 14px;border-top:1px solid #e4e4e7;color:#52525b;">${escapeHtml(
                item.quantities.map(([unit, qty]) => `${formatReportNumber(qty)} ${unit}`).join(" + ") || "—",
              )}</td>
              <td style="padding:10px 14px;border-top:1px solid #e4e4e7;text-align:right;font-weight:600;color:#111111;font-variant-numeric:tabular-nums;">${escapeHtml(formatReportIdr(item.amount))}</td>
              <td style="padding:10px 14px;border-top:1px solid #e4e4e7;text-align:right;">
                <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;${getMovementBadgeStyle(item.status)}">${escapeHtml(item.status)}</span>
              </td>
            </tr>`,
        )
        .join("")
    : `<tr><td colspan="4" style="padding:12px 14px;border-top:1px solid #e4e4e7;color:#71717a;">Belum ada barang dari nota pada periode ini.</td></tr>`;

  const noteHtml = note?.trim()
    ? `<div style="margin:0 0 20px;padding:14px 16px;border-left:3px solid #059669;background:#ecfdf5;border-radius:8px;">
         <p style="margin:0 0 4px;font-size:12px;font-weight:600;color:#047857;">Catatan dari ${escapeHtml(senderName)}</p>
         <p style="margin:0;font-size:14px;line-height:1.5;color:#111111;white-space:pre-line;">${escapeHtml(note.trim())}</p>
       </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:28px 16px;background:#f4f4f5;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111111;-webkit-font-smoothing:antialiased;">
  <div style="max-width:620px;margin:0 auto;background:#ffffff;border:1px solid #e4e4e7;border-radius:16px;overflow:hidden;">
    <div style="padding:20px 24px;border-bottom:1px solid #e4e4e7;">
      <table role="presentation" style="width:100%;border-collapse:collapse;">
        <tr>
          <td style="vertical-align:middle;">
            <table role="presentation" style="border-collapse:collapse;">
              <tr>
                <td style="width:32px;height:32px;background:#111111;border-radius:9px;text-align:center;vertical-align:middle;color:#ffffff;font-size:16px;font-weight:700;">O</td>
                <td style="padding-left:10px;font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#111111;">Onyxa</td>
              </tr>
            </table>
          </td>
          <td style="text-align:right;vertical-align:middle;">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:#ecfdf5;border:1px solid #a7f3d0;color:#047857;font-size:11px;font-weight:600;">Laporan Keuangan</span>
          </td>
        </tr>
      </table>
    </div>

    <div style="padding:24px;">
      <h1 style="margin:0;font-size:22px;line-height:1.3;font-weight:700;letter-spacing:-0.02em;color:#111111;">${escapeHtml(businessName)}</h1>
      <p style="margin:6px 0 20px;font-size:14px;color:#71717a;">Periode ${escapeHtml(periodLabel)} &middot; Dibuat ${escapeHtml(exportedDate)}</p>

      ${noteHtml}

      <table role="presentation" style="width:100%;border-collapse:separate;border-spacing:8px;margin:-8px -8px 12px;">
        <tr>
          <td style="width:50%;padding:14px 16px;border:1px solid #e4e4e7;border-radius:12px;vertical-align:top;background:#ffffff;">
            <p style="margin:0;font-size:12px;font-weight:500;color:#71717a;">Total uang masuk</p>
            <p style="margin:6px 0 4px;font-size:20px;font-weight:700;color:#111111;font-variant-numeric:tabular-nums;">${escapeHtml(formatReportIdr(dashboard.income))}</p>
            <p style="margin:0;font-size:12px;color:#71717a;">Cash ${escapeHtml(formatReportIdr(cashTotal))} &middot; QRIS ${escapeHtml(formatReportIdr(qrisTotal))}</p>
          </td>
          <td style="width:50%;padding:14px 16px;border:1px solid #e4e4e7;border-radius:12px;vertical-align:top;background:#ffffff;">
            <p style="margin:0;font-size:12px;font-weight:500;color:#71717a;">Pengeluaran belanja</p>
            <p style="margin:6px 0 4px;font-size:20px;font-weight:700;color:#111111;font-variant-numeric:tabular-nums;">${escapeHtml(formatReportIdr(dashboard.expense))}</p>
            <p style="margin:0;font-size:12px;color:#71717a;">${purchases.length} nota tersimpan</p>
          </td>
        </tr>
        <tr>
          <td style="width:50%;padding:14px 16px;border:1px solid #e4e4e7;border-radius:12px;vertical-align:top;background:#ffffff;">
            <p style="margin:0;font-size:12px;font-weight:500;color:#71717a;">Estimasi profit bersih</p>
            <p style="margin:6px 0 4px;font-size:20px;font-weight:700;color:${dashboard.balance >= 0 ? "#047857" : "#dc2626"};font-variant-numeric:tabular-nums;">${escapeHtml(formatReportIdr(dashboard.balance))}</p>
            <p style="margin:0;font-size:12px;color:#71717a;">Selisih kas masuk &amp; belanja</p>
          </td>
          <td style="width:50%;padding:14px 16px;border:1px solid #e4e4e7;border-radius:12px;vertical-align:top;background:#ffffff;">
            <p style="margin:0;font-size:12px;font-weight:500;color:#71717a;">Rata-rata setoran / hari</p>
            <p style="margin:6px 0 4px;font-size:20px;font-weight:700;color:#111111;font-variant-numeric:tabular-nums;">${escapeHtml(averageText)}</p>
            <p style="margin:0;font-size:12px;color:#71717a;">${settlements.length} entri (${dashboard.depositDays} hari setoran)</p>
          </td>
        </tr>
      </table>

      <div style="margin:20px 0 24px;">
        <a href="${escapeHtml(dashboardUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:11px 18px;border-radius:10px;background:#111111;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;">Lihat di Beranda Onyxa &rarr;</a>
      </div>

      <h2 style="margin:0 0 10px;font-size:15px;font-weight:600;color:#111111;">Pengeluaran per kategori barang</h2>
      <div style="border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;margin-bottom:22px;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f4f4f5;color:#71717a;">
              <th style="padding:9px 14px;text-align:left;font-weight:500;">Kategori</th>
              <th style="padding:9px 14px;text-align:right;font-weight:500;">Porsi</th>
              <th style="padding:9px 14px;text-align:right;font-weight:500;">Nominal</th>
            </tr>
          </thead>
          <tbody>${categoryRowsHtml}</tbody>
        </table>
      </div>

      <h2 style="margin:0 0 10px;font-size:15px;font-weight:600;color:#111111;">Ringkasan pergerakan barang${dashboard.ranking.length > 10 ? " (10 teratas)" : ""}</h2>
      <div style="border:1px solid #e4e4e7;border-radius:12px;overflow:hidden;">
        <table style="width:100%;border-collapse:collapse;font-size:13px;">
          <thead>
            <tr style="background:#f4f4f5;color:#71717a;">
              <th style="padding:9px 14px;text-align:left;font-weight:500;">Barang</th>
              <th style="padding:9px 14px;text-align:left;font-weight:500;">Qty</th>
              <th style="padding:9px 14px;text-align:right;font-weight:500;">Nominal</th>
              <th style="padding:9px 14px;text-align:right;font-weight:500;">Status</th>
            </tr>
          </thead>
          <tbody>${rankingRowsHtml}</tbody>
        </table>
      </div>

      <p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#71717a;">
        ${escapeHtml(attachmentNote.html)}
      </p>
    </div>

    <div style="padding:14px 24px;background:#f4f4f5;border-top:1px solid #e4e4e7;font-size:12px;color:#71717a;">
      Dikirim oleh ${escapeHtml(senderName)} melalui <strong style="color:#111111;">Onyxa</strong>.
    </div>
  </div>
</body>
</html>`;

  const textLines = [
    `Onyxa — Ringkasan Laporan Keuangan ${businessName}`,
    `Periode: ${periodLabel} (${period.start} s/d ${period.end})`,
    `Tanggal dibuat: ${exportedDate}`,
    ...(note?.trim() ? ["", `Catatan (${senderName}): ${note.trim()}`] : []),
    "",
    `Total uang masuk: ${formatReportIdr(dashboard.income)} (Cash ${formatReportIdr(cashTotal)}, QRIS ${formatReportIdr(qrisTotal)})`,
    `Pengeluaran belanja: ${formatReportIdr(dashboard.expense)} (${purchases.length} nota tersimpan)`,
    `Estimasi profit bersih: ${formatReportIdr(dashboard.balance)}`,
    `Rata-rata setoran/hari: ${averageText} (${settlements.length} entri dari ${dashboard.depositDays} hari)`,
    "",
    "Pengeluaran per kategori barang:",
    ...(dashboard.categories.length
      ? dashboard.categories.map((cat) => `- ${cat.name}: ${formatReportIdr(cat.value)}`)
      : ["- Belum ada pengeluaran pada periode ini"]),
    "",
    `Ringkasan pergerakan barang${dashboard.ranking.length > 10 ? " (10 teratas)" : ""}:`,
    ...(topRanking.length
      ? topRanking.map(
          (item) =>
            `- ${item.name} (${item.quantities.map(([unit, qty]) => `${formatReportNumber(qty)} ${unit}`).join(" + ") || "—"}): ${formatReportIdr(item.amount)} [${item.status}]`,
        )
      : ["- Belum ada barang dari nota pada periode ini"]),
    "",
    `Lihat langsung di Beranda Onyxa: ${dashboardUrl}`,
    "",
    attachmentNote.text,
  ];

  return { subject, html, text: textLines.join("\n") };
}
