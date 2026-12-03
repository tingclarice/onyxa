import "server-only";
import ExcelJS from "exceljs";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  formatReportIdr,
  formatReportNumber,
  formatReportPeriodLabel,
  type ReportExportBuildInput,
} from "../core/report-export-rules";

const IDR_NUM_FMT = '"Rp"#,##0;-"Rp"#,##0;"Rp"0';

function styleHeaderRow(row: ExcelJS.Row) {
  row.eachCell((cell) => {
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF111111" },
    };
    cell.font = { bold: true, color: { argb: "FFFFFFFF" }, size: 10 };
    cell.alignment = { vertical: "middle" };
    cell.border = {
      bottom: { style: "thin", color: { argb: "FFE4E4E7" } },
    };
  });
  row.height = 24;
}

function setColumnWidths(sheet: ExcelJS.Worksheet, widths: number[]) {
  widths.forEach((width, idx) => {
    sheet.getColumn(idx + 1).width = width;
  });
}

export async function buildFinanceReportExcel(
  input: ReportExportBuildInput,
): Promise<Buffer> {
  const { businessName, period, exportedDate, dashboard, settlements, purchases } = input;
  const periodLabel = formatReportPeriodLabel(period);
  const cashTotal = dashboard.channels.find((c) => c.name === "Cash")?.value ?? 0;
  const qrisTotal = dashboard.channels.find((c) => c.name === "QRIS")?.value ?? 0;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Onyxa";
  workbook.created = new Date();

  const summary = workbook.addWorksheet("Ringkasan");
  setColumnWidths(summary, [34, 24]);

  const titleRow = summary.addRow([`Laporan Keuangan — ${businessName}`]);
  titleRow.font = { bold: true, size: 14, color: { argb: "FF111111" } };
  const subtitleRow = summary.addRow([
    `Periode: ${periodLabel} (${period.start} s/d ${period.end})`,
    `Diekspor: ${exportedDate}`,
  ]);
  subtitleRow.font = { size: 10, color: { argb: "FF71717A" } };
  summary.addRow([]);

  styleHeaderRow(summary.addRow(["Ringkasan Keuangan", "Nilai"]));
  const kpiRows: Array<{ label: string; value: number | string; isCurrency?: boolean }> = [
    { label: "Total Uang Masuk", value: dashboard.income, isCurrency: true },
    { label: "Pemasukan Cash", value: cashTotal, isCurrency: true },
    { label: "Pemasukan QRIS", value: qrisTotal, isCurrency: true },
    { label: "Pengeluaran Belanja", value: dashboard.expense, isCurrency: true },
    { label: "Estimasi Profit Bersih", value: dashboard.balance, isCurrency: true },
    { label: "Hari Dengan Setoran", value: dashboard.depositDays },
    {
      label: "Rata-rata Setoran per Hari",
      value: dashboard.average === null ? "—" : Math.round(dashboard.average),
      isCurrency: dashboard.average !== null,
    },
  ];
  for (const item of kpiRows) {
    const row = summary.addRow([item.label, item.value]);
    if (item.isCurrency) {
      row.getCell(2).numFmt = IDR_NUM_FMT;
    }
    row.getCell(2).font = { bold: item.label === "Estimasi Profit Bersih" };
  }

  summary.addRow([]);
  styleHeaderRow(summary.addRow(["Pengeluaran per Kategori Barang", "Nominal"]));
  if (dashboard.categories.length) {
    for (const cat of dashboard.categories) {
      const row = summary.addRow([cat.name, cat.value]);
      row.getCell(2).numFmt = IDR_NUM_FMT;
    }
  } else {
    summary.addRow(["Belum ada pengeluaran pada periode ini", 0]);
  }

  const cashFlowSheet = workbook.addWorksheet("Arus Kas", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  setColumnWidths(cashFlowSheet, [18, 18, 18, 18]);
  styleHeaderRow(
    cashFlowSheet.addRow(["Tanggal Awal Bucket", "Uang Masuk", "Pengeluaran", "Selisih"]),
  );
  for (const item of dashboard.cashFlow) {
    const row = cashFlowSheet.addRow([
      item.date,
      item.income,
      item.expense,
      Math.round((item.income - item.expense) * 100) / 100,
    ]);
    row.getCell(2).numFmt = IDR_NUM_FMT;
    row.getCell(3).numFmt = IDR_NUM_FMT;
    row.getCell(4).numFmt = IDR_NUM_FMT;
  }

  const settlementSheet = workbook.addWorksheet("Setoran Pemasukan", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  setColumnWidths(settlementSheet, [14, 18, 18, 18, 24]);
  styleHeaderRow(
    settlementSheet.addRow(["Tanggal", "Cash", "QRIS", "Total Setoran", "Dicatat Oleh"]),
  );
  for (const entry of settlements) {
    const row = settlementSheet.addRow([
      entry.date,
      entry.cash,
      entry.qris,
      Math.round((entry.cash + entry.qris) * 100) / 100,
      entry.member,
    ]);
    row.getCell(2).numFmt = IDR_NUM_FMT;
    row.getCell(3).numFmt = IDR_NUM_FMT;
    row.getCell(4).numFmt = IDR_NUM_FMT;
  }

  const purchaseSheet = workbook.addWorksheet("Nota Pengeluaran", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  setColumnWidths(purchaseSheet, [14, 24, 18, 52]);
  styleHeaderRow(
    purchaseSheet.addRow(["Tanggal", "Supplier", "Total", "Rincian Barang"]),
  );
  for (const receipt of purchases) {
    const row = purchaseSheet.addRow([
      receipt.date,
      receipt.supplierName,
      receipt.total,
      receipt.itemsSummary || "—",
    ]);
    row.getCell(3).numFmt = IDR_NUM_FMT;
    row.getCell(4).alignment = { wrapText: true };
  }

  const movementSheet = workbook.addWorksheet("Pergerakan Barang", {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  setColumnWidths(movementSheet, [28, 20, 18, 22, 18]);
  styleHeaderRow(
    movementSheet.addRow([
      "Nama Barang",
      "Total Qty Masuk",
      "Total Nominal",
      "Rata-rata Restock (Hari)",
      "Status",
    ]),
  );
  for (const item of dashboard.ranking) {
    const row = movementSheet.addRow([
      item.name,
      item.quantities.map(([unit, qty]) => `${formatReportNumber(qty)} ${unit}`).join(" + ") || "—",
      item.amount,
      item.interval === null ? "—" : Math.round(item.interval * 10) / 10,
      item.status,
    ]);
    row.getCell(3).numFmt = IDR_NUM_FMT;
  }

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

function readTableFinalY(doc: jsPDF, fallbackY: number): number {
  const candidate = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
  return typeof candidate?.finalY === "number" ? candidate.finalY : fallbackY;
}

export async function buildFinanceReportPdf(
  input: ReportExportBuildInput,
): Promise<Buffer> {
  const { businessName, period, exportedDate, dashboard, settlements, purchases } = input;
  const periodLabel = formatReportPeriodLabel(period);
  const cashTotal = dashboard.channels.find((c) => c.name === "Cash")?.value ?? 0;
  const qrisTotal = dashboard.channels.find((c) => c.name === "QRIS")?.value ?? 0;
  const averageText = dashboard.average === null ? "—" : formatReportIdr(dashboard.average);

  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Onyxa brand header bar
  doc.setFillColor(17, 17, 17);
  doc.roundedRect(margin, 14, 9, 9, 2, 2, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.text("O", margin + 4.5, 20.1, { align: "center" });

  doc.setTextColor(17, 17, 17);
  doc.setFontSize(14);
  doc.text("Onyxa", margin + 12, 20);

  doc.setFillColor(236, 253, 245);
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(pageWidth - margin - 38, 14.5, 38, 7.5, 3.5, 3.5, "FD");
  doc.setTextColor(4, 120, 87);
  doc.setFontSize(8.5);
  doc.text("Laporan Keuangan", pageWidth - margin - 19, 19.4, { align: "center" });

  doc.setDrawColor(228, 228, 231);
  doc.line(margin, 27, pageWidth - margin, 27);

  // Business & period title
  doc.setTextColor(17, 17, 17);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(businessName, margin, 36);

  doc.setTextColor(113, 113, 122);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(`Periode ${periodLabel} · Diekspor ${exportedDate}`, margin, 42);

  // 2x2 KPI cards
  const cardGap = 4;
  const cardWidth = (contentWidth - cardGap) / 2;
  const cardHeight = 20;
  const cards = [
    {
      label: "Total uang masuk",
      value: formatReportIdr(dashboard.income),
      sub: `Cash ${formatReportIdr(cashTotal)} · QRIS ${formatReportIdr(qrisTotal)}`,
      accent: [17, 17, 17] as const,
    },
    {
      label: "Pengeluaran belanja",
      value: formatReportIdr(dashboard.expense),
      sub: `${purchases.length} nota tersimpan`,
      accent: [17, 17, 17] as const,
    },
    {
      label: "Estimasi profit bersih",
      value: formatReportIdr(dashboard.balance),
      sub: "Selisih kas masuk dan belanja",
      accent: dashboard.balance >= 0 ? ([4, 120, 87] as const) : ([220, 38, 38] as const),
    },
    {
      label: "Rata-rata setoran / hari",
      value: averageText,
      sub: `${settlements.length} entri (${dashboard.depositDays} hari setoran)`,
      accent: [17, 17, 17] as const,
    },
  ];

  cards.forEach((card, index) => {
    const col = index % 2;
    const row = Math.floor(index / 2);
    const x = margin + col * (cardWidth + cardGap);
    const y = 48 + row * (cardHeight + cardGap);
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(228, 228, 231);
    doc.roundedRect(x, y, cardWidth, cardHeight, 2.5, 2.5, "FD");

    doc.setTextColor(113, 113, 122);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.text(card.label, x + 4, y + 5.5);

    doc.setTextColor(card.accent[0], card.accent[1], card.accent[2]);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(card.value, x + 4, y + 12.2);

    doc.setTextColor(113, 113, 122);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.text(card.sub, x + 4, y + 17);
  });

  let cursorY = 48 + 2 * cardHeight + cardGap + 8;

  const drawSectionHeading = (title: string) => {
    if (cursorY > 260) {
      doc.addPage();
      cursorY = 18;
    }
    doc.setTextColor(17, 17, 17);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text(title, margin, cursorY);
    cursorY += 3;
  };

  // 1. Kategori pengeluaran
  drawSectionHeading("Pengeluaran per Kategori Barang");
  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: "grid",
    headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [17, 17, 17] },
    head: [["Kategori", "Nominal"]],
    body: dashboard.categories.length
      ? dashboard.categories.map((cat) => [cat.name, formatReportIdr(cat.value)])
      : [["Belum ada pengeluaran pada periode ini.", "—"]],
    columnStyles: { 1: { halign: "right" } },
  });
  cursorY = readTableFinalY(doc, cursorY) + 8;

  // 2. Pergerakan barang
  drawSectionHeading("Pergerakan Barang");
  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: "grid",
    headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [17, 17, 17] },
    head: [["Barang", "Total Qty", "Total Nominal", "Restock", "Status"]],
    body: dashboard.ranking.length
      ? dashboard.ranking.map((item) => [
          item.name,
          item.quantities.map(([unit, qty]) => `${formatReportNumber(qty)} ${unit}`).join(" + ") || "—",
          formatReportIdr(item.amount),
          item.interval === null ? "—" : `${formatReportNumber(item.interval)} hari`,
          item.status,
        ])
      : [["Belum ada barang dari nota pada periode ini.", "—", "—", "—", "—"]],
    columnStyles: { 2: { halign: "right" } },
  });
  cursorY = readTableFinalY(doc, cursorY) + 8;

  // 3. Rincian setoran pemasukan
  drawSectionHeading("Rincian Setoran Pemasukan");
  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: "grid",
    headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [17, 17, 17] },
    head: [["Tanggal", "Cash", "QRIS", "Total", "Dicatat Oleh"]],
    body: settlements.length
      ? settlements.map((entry) => [
          entry.date,
          formatReportIdr(entry.cash),
          formatReportIdr(entry.qris),
          formatReportIdr(entry.cash + entry.qris),
          entry.member,
        ])
      : [["Belum ada setoran pada periode ini.", "—", "—", "—", "—"]],
    columnStyles: {
      1: { halign: "right" },
      2: { halign: "right" },
      3: { halign: "right" },
    },
  });
  cursorY = readTableFinalY(doc, cursorY) + 8;

  // 4. Rincian nota pengeluaran
  drawSectionHeading("Rincian Nota Pengeluaran");
  autoTable(doc, {
    startY: cursorY,
    margin: { left: margin, right: margin },
    theme: "grid",
    headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255], fontSize: 8.5 },
    bodyStyles: { fontSize: 8.5, textColor: [17, 17, 17] },
    head: [["Tanggal", "Supplier", "Total", "Rincian Barang"]],
    body: purchases.length
      ? purchases.map((receipt) => [
          receipt.date,
          receipt.supplierName,
          formatReportIdr(receipt.total),
          receipt.itemsSummary || "—",
        ])
      : [["Belum ada nota tersimpan pada periode ini.", "—", "—", "—"]],
    columnStyles: { 2: { halign: "right" } },
  });

  // Page footer on every page
  const pageCount = doc.getNumberOfPages();
  const pageHeight = doc.internal.pageSize.getHeight();
  for (let page = 1; page <= pageCount; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(113, 113, 122);
    doc.text(`Onyxa · ${businessName}`, margin, pageHeight - 8);
    doc.text(`Halaman ${page} dari ${pageCount}`, pageWidth - margin, pageHeight - 8, {
      align: "right",
    });
  }

  return Buffer.from(doc.output("arraybuffer"));
}
