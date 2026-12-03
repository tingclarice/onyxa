import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildFinanceReportCsv,
  buildFinanceReportEmail,
  buildReportFilename,
  escapeCsvCell,
} from "./report-export-rules";
import type { FinanceDashboard } from "../types/finance";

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

test("escapeCsvCell neutralizes spreadsheet formula prefixes while keeping negative numbers numeric", () => {
  assert.equal(escapeCsvCell(-25000), "-25000");
  assert.equal(escapeCsvCell("=CMD('calc')"), "'=CMD('calc')");
  assert.equal(escapeCsvCell("+SUM(A1:A2)"), "'+SUM(A1:A2)");
  assert.equal(escapeCsvCell("Kopi, \"Arabika\""), '"Kopi, ""Arabika"""');
});

test("buildReportFilename generates a safe slugged csv filename", () => {
  assert.equal(
    buildReportFilename("Kopi Nusantara & Co!", { start: "2026-12-01", end: "2026-12-31" }),
    "laporan-keuangan-kopi-nusantara-co-2026-12-01-sd-2026-12-31.csv",
  );
});

test("buildFinanceReportCsv outputs UTF-8 BOM, summary metrics, and detail tables", () => {
  const csv = buildFinanceReportCsv({
    businessName: "Kopi Nusantara",
    period: { start: "2026-12-01", end: "2026-12-02" },
    exportedDate: "2026-12-03",
    dashboard: sampleDashboard,
    settlements: [{ date: "2026-12-01", cash: 600000, qris: 400000, member: "Clarice" }],
    purchases: [
      {
        date: "2026-12-01",
        supplierName: "=Supplier Nakal",
        total: 250000,
        itemsSummary: "Biji Kopi (5 kg)",
      },
    ],
  });

  assert.ok(csv.startsWith("\uFEFF"));
  assert.match(csv, /Total Uang Masuk \(Rp\),1500000/);
  assert.match(csv, /Pemasukan Cash \(Rp\),900000/);
  assert.match(csv, /2026-12-01,600000,400000,1000000,Clarice/);
  assert.match(csv, /2026-12-01,'=Supplier Nakal,250000/);
  assert.match(csv, /Biji Kopi,5 kg,450000,7,Cepat/);
});

test("buildFinanceReportEmail escapes HTML content and builds subject, html, and text", () => {
  const email = buildFinanceReportEmail({
    businessName: "Warung <Aman>",
    period: { start: "2026-12-01", end: "2026-12-31" },
    exportedDate: "2026-12-03",
    dashboard: sampleDashboard,
    settlements: [{ date: "2026-12-01", cash: 900000, qris: 600000, member: "Clarice" }],
    purchases: [],
    senderName: "Clarice <Owner>",
    dashboardUrl: "https://onyxa.example.com/beranda?start=2026-12-01&end=2026-12-31",
    note: "Mohon dicek <script>alert(1)</script>",
    includeCsv: true,
  });

  assert.match(email.subject, /Warung <Aman>/);
  assert.ok(!email.html.includes("<script>"));
  assert.ok(email.html.includes("Warung &lt;Aman&gt;"));
  assert.ok(email.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.match(email.html, /Lihat di Beranda Onyxa/);
  assert.match(email.html, /https:\/\/onyxa\.example\.com\/beranda\?start=2026-12-01&amp;end=2026-12-31/);
  assert.match(email.html, /File CSV terlampir/);
  assert.match(email.text, /Estimasi profit bersih/);
  assert.match(email.text, /https:\/\/onyxa\.example\.com\/beranda\?start=2026-12-01&end=2026-12-31/);
});
