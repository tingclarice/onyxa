import assert from "node:assert/strict";
import { test } from "node:test";
import { buildFinanceReportEmail, buildReportFilename } from "./report-export-rules";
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

test("buildReportFilename generates a safe slugged xlsx or pdf filename", () => {
  assert.equal(
    buildReportFilename("Kopi Nusantara & Co!", { start: "2026-12-01", end: "2026-12-31" }, "xlsx"),
    "laporan-keuangan-kopi-nusantara-co-2026-12-01-sd-2026-12-31.xlsx",
  );
  assert.equal(
    buildReportFilename("Kopi Nusantara & Co!", { start: "2026-12-01", end: "2026-12-31" }, "pdf"),
    "laporan-keuangan-kopi-nusantara-co-2026-12-01-sd-2026-12-31.pdf",
  );
});

test("buildFinanceReportEmail escapes HTML content and describes excel/pdf attachment", () => {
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
    attachmentFormat: "xlsx",
  });

  assert.match(email.subject, /Warung <Aman>/);
  assert.ok(!email.html.includes("<script>"));
  assert.ok(email.html.includes("Warung &lt;Aman&gt;"));
  assert.ok(email.html.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.match(email.html, /Lihat di Beranda Onyxa/);
  assert.match(email.html, /File Excel \(\.xlsx\) terlampir/);
  assert.match(email.text, /Estimasi profit bersih/);

  const pdfEmail = buildFinanceReportEmail({
    businessName: "Warung Aman",
    period: { start: "2026-12-01", end: "2026-12-31" },
    exportedDate: "2026-12-03",
    dashboard: sampleDashboard,
    settlements: [],
    purchases: [],
    senderName: "Clarice",
    dashboardUrl: "https://onyxa.example.com/beranda",
    attachmentFormat: "pdf",
  });
  assert.match(pdfEmail.html, /File PDF \(\.pdf\) terlampir/);
});
