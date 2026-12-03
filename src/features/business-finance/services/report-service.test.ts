import assert from "node:assert/strict";
import { mock, test } from "node:test";
import type { ReportEmailMessage } from "../types/finance";

mock.module("server-only", {});

let mockRole: "OWNER" | "STAFF" | null = "OWNER";
const sentMessages: ReportEmailMessage[] = [];

mock.module("../repository/finance-repository", {
  namedExports: {
    findFinanceReportContext: async () =>
      mockRole
        ? {
            id: "member-1",
            role: mockRole,
            businessName: "Kopi Onyxa",
            userName: "Clarice",
          }
        : null,
    listPeriodSettlementDetails: async () => [
      { date: "2026-12-01", cash: 500000, qris: 300000, member: "Clarice" },
    ],
    listPeriodPurchases: async () => [
      {
        date: "2026-12-01",
        total: 200000,
        lines: [
          {
            itemId: "item-1",
            name: "Biji Kopi",
            category: "COGS",
            quantity: 2,
            unit: "kg",
            amount: 200000,
          },
        ],
      },
    ],
    listPeriodPurchaseDetails: async () => [
      {
        date: "2026-12-01",
        supplierName: "Roastery Jaya",
        total: 200000,
        itemsSummary: "Biji Kopi (2 kg)",
      },
    ],
  },
});

mock.module("../repository/smtp-mailer", {
  namedExports: {
    getAppBaseUrl: () => "https://onyxa.example.com",
    sendSmtpReportEmail: async (message: ReportEmailMessage) => {
      sentMessages.push(message);
    },
  },
});

test("exportPeriodReportCsv requires owner role and builds csv payload", async () => {
  const { exportPeriodReportCsv } = await import("./report-service");

  mockRole = "STAFF";
  await assert.rejects(
    exportPeriodReportCsv("biz-1", "user-1", { start: "2026-12-01", end: "2026-12-31" }),
    /Owner/,
  );

  mockRole = "OWNER";
  const result = await exportPeriodReportCsv(
    "biz-1",
    "user-1",
    { start: "2026-12-01", end: "2026-12-31" },
    new Date("2026-12-03T10:00:00Z"),
  );

  assert.equal(result.filename, "laporan-keuangan-kopi-onyxa-2026-12-01-sd-2026-12-31.csv");
  assert.match(result.csv, /Total Uang Masuk \(Rp\),800000/);
  assert.match(result.csv, /Roastery Jaya/);
});

test("sendPeriodReportEmail sends formatted email with optional csv attachment", async () => {
  const { sendPeriodReportEmail } = await import("./report-service");
  sentMessages.length = 0;
  mockRole = "OWNER";

  const withAttachment = await sendPeriodReportEmail(
    "biz-1",
    "user-1",
    {
      recipientEmail: "Akuntan@Example.com",
      start: "2026-12-01",
      end: "2026-12-31",
      note: "Rekap Desember",
      includeCsv: true,
    },
    new Date("2026-12-03T10:00:00Z"),
  );

  assert.equal(withAttachment.recipientEmail, "akuntan@example.com");
  assert.equal(sentMessages.length, 1);
  assert.equal(sentMessages[0].to, "akuntan@example.com");
  assert.equal(sentMessages[0].attachments?.length, 1);
  assert.match(sentMessages[0].html, /Rekap Desember/);

  await sendPeriodReportEmail(
    "biz-1",
    "user-1",
    {
      recipientEmail: "owner@example.com",
      start: "2026-12-01",
      end: "2026-12-31",
      note: "",
      includeCsv: false,
    },
    new Date("2026-12-03T10:00:00Z"),
  );

  assert.equal(sentMessages.length, 2);
  assert.equal(sentMessages[1].attachments, undefined);
});
