import assert from "node:assert/strict";
import { mock, test } from "node:test";
import ExcelJS from "exceljs";
import type { FinanceDashboard } from "../types/finance";

mock.module("server-only", {});

const sampleDashboard: FinanceDashboard = {
  income: 1500000,
  expense: 450000,
  balance: 1050000,
  average: 750000,
  depositDays: 2,
  chartInterval: "day",
  cashFlow: [
    { date: "2026-12-01", income: 1000000, expense: 250000 },
    { date: "2026-12-02", income: 500000, expense: 200000 },
  ],
  channels: [
    { name: "Cash", value: 900000 },
    { name: "QRIS", value: 600000 },
  ],
  categories: [{ name: "COGS", value: 450000 }],
  ranking: [
    {
      key: "item-1",
      name: "Biji Kopi",
      quantities: [["kg", 5]],
      amount: 450000,
      interval: 7,
      status: "Cepat",
    },
  ],
};

test("buildFinanceReportExcel builds a readable multi-sheet xlsx workbook", async () => {
  const { buildFinanceReportExcel } = await import("./report-document-builder");
  const buffer = await buildFinanceReportExcel({
    businessName: "Kopi Onyxa",
    period: { start: "2026-12-01", end: "2026-12-31" },
    exportedDate: "2026-12-03",
    dashboard: sampleDashboard,
    settlements: [{ date: "2026-12-01", cash: 900000, qris: 600000, member: "Clarice" }],
    purchases: [
      {
        date: "2026-12-01",
        supplierName: "Roastery Jaya",
        total: 450000,
        itemsSummary: "Biji Kopi (5 kg)",
      },
    ],
  });

  assert.ok(buffer.length > 0);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  assert.deepEqual(
    workbook.worksheets.map((ws) => ws.name),
    ["Ringkasan", "Arus Kas", "Setoran Pemasukan", "Nota Pengeluaran", "Pergerakan Barang"],
  );
  assert.equal(workbook.getWorksheet("Ringkasan")?.getCell("A1").value, "Laporan Keuangan — Kopi Onyxa");
});

test("buildFinanceReportPdf generates a valid PDF binary", async () => {
  const { buildFinanceReportPdf } = await import("./report-document-builder");
  const buffer = await buildFinanceReportPdf({
    businessName: "Kopi Onyxa",
    period: { start: "2026-12-01", end: "2026-12-31" },
    exportedDate: "2026-12-03",
    dashboard: sampleDashboard,
    settlements: [{ date: "2026-12-01", cash: 900000, qris: 600000, member: "Clarice" }],
    purchases: [
      {
        date: "2026-12-01",
        supplierName: "Roastery Jaya",
        total: 450000,
        itemsSummary: "Biji Kopi (5 kg)",
      },
    ],
  });

  assert.ok(buffer.length > 500);
  assert.equal(buffer.subarray(0, 5).toString("ascii"), "%PDF-");
});
