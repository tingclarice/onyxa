import type {
  DashboardPeriod,
  FinanceDashboard,
  ReportPurchaseDetail,
  ReportSettlementDetail,
} from "../types/finance";

const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;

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

function formatIdr(amount: number): string {
  return idrFormatter.format(amount).replace(/\u00a0/g, "");
}

function formatPeriodLabel(period: DashboardPeriod): string {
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

/** Neutralizes spreadsheet formula injection in string cells and quotes RFC 4180 delimiters. */
export function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  const safe = CSV_FORMULA_PREFIX.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

function toCsvRow(cells: Array<string | number | null | undefined>): string {
  return cells.map(escapeCsvCell).join(",");
}

export function buildReportFilename(businessName: string, period: DashboardPeriod): string {
  const slug = businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  const prefix = slug || "usaha";
  return `laporan-keuangan-${prefix}-${period.start}-sd-${period.end}.csv`;
}

export interface ReportExportBuildInput {
  businessName: string;
  period: DashboardPeriod;
  exportedDate: string;
  dashboard: FinanceDashboard;
  settlements: ReportSettlementDetail[];
  purchases: ReportPurchaseDetail[];
}

export function buildFinanceReportCsv(input: ReportExportBuildInput): string {
  const { businessName, period, exportedDate, dashboard, settlements, purchases } = input;
  const cashTotal = dashboard.channels.find((c) => c.name === "Cash")?.value ?? 0;
  const qrisTotal = dashboard.channels.find((c) => c.name === "QRIS")?.value ?? 0;

  const lines: string[] = [
    toCsvRow(["LAPORAN KEUANGAN USAHA"]),
    toCsvRow(["Nama Usaha", businessName]),
    toCsvRow(["Periode", `${period.start} s/d ${period.end}`]),
    toCsvRow(["Tanggal Ekspor", exportedDate]),
    "",
    toCsvRow(["RINGKASAN KEUANGAN"]),
    toCsvRow(["Metrik", "Nilai"]),
    toCsvRow(["Total Uang Masuk (Rp)", dashboard.income]),
    toCsvRow(["Pemasukan Cash (Rp)", cashTotal]),
    toCsvRow(["Pemasukan QRIS (Rp)", qrisTotal]),
    toCsvRow(["Pengeluaran Belanja (Rp)", dashboard.expense]),
    toCsvRow(["Estimasi Profit Bersih (Rp)", dashboard.balance]),
    toCsvRow(["Hari Dengan Setoran", dashboard.depositDays]),
    toCsvRow([
      "Rata-rata Setoran per Hari (Rp)",
      dashboard.average === null ? "" : Math.round(dashboard.average * 100) / 100,
    ]),
    "",
    toCsvRow(["PENGELUARAN PER KATEGORI BARANG"]),
    toCsvRow(["Kategori", "Total (Rp)"]),
    ...dashboard.categories.map((cat) => toCsvRow([cat.name, cat.value])),
    "",
    toCsvRow(["ARUS KAS PER PERIODE", `Interval: ${dashboard.chartInterval}`]),
    toCsvRow(["Tanggal Awal Bucket", "Uang Masuk (Rp)", "Pengeluaran (Rp)", "Selisih (Rp)"]),
    ...dashboard.cashFlow.map((row) =>
      toCsvRow([row.date, row.income, row.expense, Math.round((row.income - row.expense) * 100) / 100]),
    ),
    "",
    toCsvRow(["RINCIAN SETORAN PEMASUKAN"]),
    toCsvRow(["Tanggal", "Cash (Rp)", "QRIS (Rp)", "Total Setoran (Rp)", "Dicatat Oleh"]),
    ...settlements.map((entry) =>
      toCsvRow([
        entry.date,
        entry.cash,
        entry.qris,
        Math.round((entry.cash + entry.qris) * 100) / 100,
        entry.member,
      ]),
    ),
    "",
    toCsvRow(["RINCIAN NOTA PENGELUARAN"]),
    toCsvRow(["Tanggal", "Supplier", "Total (Rp)", "Rincian Barang"]),
    ...purchases.map((receipt) =>
      toCsvRow([receipt.date, receipt.supplierName, receipt.total, receipt.itemsSummary]),
    ),
    "",
    toCsvRow(["PERINGKAT PERGERAKAN BARANG"]),
    toCsvRow(["Nama Barang", "Total Qty Masuk", "Total Nominal (Rp)", "Rata-rata Restock (Hari)", "Status"]),
    ...dashboard.ranking.map((item) =>
      toCsvRow([
        item.name,
        item.quantities.map(([unit, qty]) => `${numberFormatter.format(qty)} ${unit}`).join(" + "),
        item.amount,
        item.interval === null ? "" : Math.round(item.interval * 100) / 100,
        item.status,
      ]),
    ),
  ];

  // UTF-8 BOM ensures Excel opens Indonesian characters and comma columns properly.
  return "\uFEFF" + lines.join("\r\n");
}

export interface ReportEmailBuildInput extends ReportExportBuildInput {
  senderName: string;
  note?: string;
  includeCsv: boolean;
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
    note,
    includeCsv,
  } = input;

  const periodLabel = formatPeriodLabel(period);
  const subject = `Laporan Keuangan ${businessName} (${periodLabel})`;
  const cashTotal = dashboard.channels.find((c) => c.name === "Cash")?.value ?? 0;
  const qrisTotal = dashboard.channels.find((c) => c.name === "QRIS")?.value ?? 0;
  const averageText = dashboard.average === null ? "—" : formatIdr(dashboard.average);
  const topRanking = dashboard.ranking.slice(0, 10);

  const categoryRowsHtml = dashboard.categories.length
    ? dashboard.categories
        .map(
          (cat) => `
            <tr>
              <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${escapeHtml(cat.name)}</td>
              <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(formatIdr(cat.value))}</td>
            </tr>`,
        )
        .join("")
    : `<tr><td colspan="2" style="padding:10px 12px;color:#6b7280;">Belum ada pengeluaran pada periode ini.</td></tr>`;

  const rankingRowsHtml = topRanking.length
    ? topRanking
        .map(
          (item) => `
            <tr>
              <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${escapeHtml(item.name)}</td>
              <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${escapeHtml(
                item.quantities.map(([unit, qty]) => `${numberFormatter.format(qty)} ${unit}`).join(" + ") || "—",
              )}</td>
              <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;text-align:right;font-variant-numeric:tabular-nums;">${escapeHtml(formatIdr(item.amount))}</td>
              <td style="padding:8px 12px;border-bottom:1px solid #e5e7eb;">${escapeHtml(item.status)}</td>
            </tr>`,
        )
        .join("")
    : `<tr><td colspan="4" style="padding:10px 12px;color:#6b7280;">Belum ada barang dari nota pada periode ini.</td></tr>`;

  const noteHtml = note?.trim()
    ? `<div style="margin:16px 0;padding:12px 14px;border-left:3px solid #087c67;background:#f8fafc;border-radius:6px;">
         <p style="margin:0 0 4px;font-size:12px;font-weight:600;color:#475569;">Catatan dari ${escapeHtml(senderName)}</p>
         <p style="margin:0;font-size:14px;color:#0f172a;white-space:pre-line;">${escapeHtml(note.trim())}</p>
       </div>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:24px;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#111827;">
  <div style="max-width:640px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;overflow:hidden;">
    <div style="padding:24px 24px 18px;border-bottom:1px solid #e5e7eb;">
      <p style="margin:0 0 4px;font-size:12px;font-weight:600;letter-spacing:0.04em;text-transform:uppercase;color:#087c67;">Onyxa · Laporan Keuangan</p>
      <h1 style="margin:0;font-size:22px;line-height:1.3;color:#111827;">${escapeHtml(businessName)}</h1>
      <p style="margin:6px 0 0;font-size:14px;color:#4b5563;">Periode ${escapeHtml(periodLabel)} · Dibuat ${escapeHtml(exportedDate)}</p>
    </div>

    <div style="padding:24px;">
      ${noteHtml}

      <table role="presentation" style="width:100%;border-collapse:separate;border-spacing:8px;margin:-8px;">
        <tr>
          <td style="width:50%;padding:14px;border:1px solid #e5e7eb;border-radius:12px;vertical-align:top;">
            <p style="margin:0;font-size:12px;color:#6b7280;">Total Uang Masuk</p>
            <p style="margin:6px 0 2px;font-size:20px;font-weight:700;color:#111827;">${escapeHtml(formatIdr(dashboard.income))}</p>
            <p style="margin:0;font-size:12px;color:#6b7280;">Cash ${escapeHtml(formatIdr(cashTotal))} · QRIS ${escapeHtml(formatIdr(qrisTotal))}</p>
          </td>
          <td style="width:50%;padding:14px;border:1px solid #e5e7eb;border-radius:12px;vertical-align:top;">
            <p style="margin:0;font-size:12px;color:#6b7280;">Pengeluaran Belanja</p>
            <p style="margin:6px 0 2px;font-size:20px;font-weight:700;color:#111827;">${escapeHtml(formatIdr(dashboard.expense))}</p>
            <p style="margin:0;font-size:12px;color:#6b7280;">${purchases.length} nota tersimpan</p>
          </td>
        </tr>
        <tr>
          <td style="width:50%;padding:14px;border:1px solid #e5e7eb;border-radius:12px;vertical-align:top;">
            <p style="margin:0;font-size:12px;color:#6b7280;">Estimasi Profit Bersih</p>
            <p style="margin:6px 0 2px;font-size:20px;font-weight:700;color:${dashboard.balance >= 0 ? "#087c67" : "#b91c1c"};">${escapeHtml(formatIdr(dashboard.balance))}</p>
            <p style="margin:0;font-size:12px;color:#6b7280;">Selisih kas masuk &amp; belanja</p>
          </td>
          <td style="width:50%;padding:14px;border:1px solid #e5e7eb;border-radius:12px;vertical-align:top;">
            <p style="margin:0;font-size:12px;color:#6b7280;">Rata-rata Setoran / Hari</p>
            <p style="margin:6px 0 2px;font-size:20px;font-weight:700;color:#111827;">${escapeHtml(averageText)}</p>
            <p style="margin:0;font-size:12px;color:#6b7280;">${settlements.length} entri (${dashboard.depositDays} hari setoran)</p>
          </td>
        </tr>
      </table>

      <h2 style="margin:24px 0 10px;font-size:15px;color:#111827;">Pengeluaran per Kategori Barang</h2>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:10px;font-size:13px;">
        <thead>
          <tr style="background:#f9fafb;color:#4b5563;">
            <th style="padding:8px 12px;text-align:left;border-bottom:1px solid #e5e7eb;">Kategori</th>
            <th style="padding:8px 12px;text-align:right;border-bottom:1px solid #e5e7eb;">Nominal</th>
          </tr>
        </thead>
        <tbody>${categoryRowsHtml}</tbody>
      </table>

      <h2 style="margin:24px 0 10px;font-size:15px;color:#111827;">Ringkasan Pergerakan Barang${dashboard.ranking.length > 10 ? " (10 Teratas)" : ""}</h2>
      <table style="width:100%;border-collapse:collapse;border:1px solid #e5e7eb;border-radius:10px;font-size:13px;">
        <thead>
          <tr style="background:#f9fafb;color:#4b5563;">
            <th style="padding:8px 12px;text-align:left;border-bottom:1px solid #e5e7eb;">Barang</th>
            <th style="padding:8px 12px;text-align:left;border-bottom:1px solid #e5e7eb;">Qty</th>
            <th style="padding:8px 12px;text-align:right;border-bottom:1px solid #e5e7eb;">Nominal</th>
            <th style="padding:8px 12px;text-align:left;border-bottom:1px solid #e5e7eb;">Status</th>
          </tr>
        </thead>
        <tbody>${rankingRowsHtml}</tbody>
      </table>

      <p style="margin:20px 0 0;font-size:12px;color:#6b7280;">
        ${includeCsv
          ? "Lampiran CSV disertakan bersama email ini untuk rincian setoran, nota pengeluaran, dan arus kas lengkap."
          : "Email ini merupakan ringkasan laporan keuangan periode terkait (tanpa lampiran CSV)."}
      </p>
    </div>

    <div style="padding:14px 24px;background:#f9fafb;border-top:1px solid #e5e7eb;font-size:12px;color:#6b7280;">
      Dikirim oleh ${escapeHtml(senderName)} melalui Onyxa.
    </div>
  </div>
</body>
</html>`;

  const textLines = [
    `LAPORAN KEUANGAN ${businessName.toUpperCase()}`,
    `Periode: ${periodLabel} (${period.start} s/d ${period.end})`,
    `Tanggal dibuat: ${exportedDate}`,
    ...(note?.trim() ? ["", `Catatan (${senderName}): ${note.trim()}`] : []),
    "",
    `Total Uang Masuk: ${formatIdr(dashboard.income)} (Cash ${formatIdr(cashTotal)}, QRIS ${formatIdr(qrisTotal)})`,
    `Pengeluaran Belanja: ${formatIdr(dashboard.expense)} (${purchases.length} nota)`,
    `Estimasi Profit Bersih: ${formatIdr(dashboard.balance)}`,
    `Rata-rata Setoran/Hari: ${averageText} (${dashboard.depositDays} hari dengan setoran)`,
    "",
    "Pengeluaran per Kategori:",
    ...(dashboard.categories.length
      ? dashboard.categories.map((cat) => `- ${cat.name}: ${formatIdr(cat.value)}`)
      : ["- Belum ada pengeluaran"]),
    "",
    includeCsv
      ? "Lampiran CSV lengkap disertakan pada email ini."
      : "Dikirim tanpa lampiran CSV.",
  ];

  return { subject, html, text: textLines.join("\n") };
}
