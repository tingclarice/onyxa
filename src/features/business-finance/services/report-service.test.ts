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

mock.module("../repository/report-document-builder", {
  namedExports: {
    buildFinanceReportExcel: async () => Buffer.from("XLSX_BYTES"),
    buildFinanceReportPdf: async () => Buffer.from("%PDF-BYTES"),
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

test("exportPeriodReportFile requires owner role and builds xlsx or pdf payload", async () => {
  const { exportPeriodReportFile } = await import("./report-service");

  mockRole = "STAFF";
  await assert.rejects(
    exportPeriodReportFile("biz-1", "user-1", {
      start: "2026-12-01",
      end: "2026-12-31",
      format: "xlsx",
    }),
    /Owner/,
  );

  mockRole = "OWNER";
  const xlsx = await exportPeriodReportFile(
    "biz-1",
    "user-1",
    { start: "2026-12-01", end: "2026-12-31", format: "xlsx" },
    new Date("2026-12-03T10:00:00Z"),
  );
  assert.equal(xlsx.filename, "laporan-keuangan-kopi-onyxa-2026-12-01-sd-2026-12-31.xlsx");
  assert.equal(
    xlsx.mimeType,
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  assert.equal(Buffer.from(xlsx.base64, "base64").toString("ascii"), "XLSX_BYTES");

  const pdf = await exportPeriodReportFile(
    "biz-1",
    "user-1",
    { start: "2026-12-01", end: "2026-12-31", format: "pdf" },
    new Date("2026-12-03T10:00:00Z"),
  );
  assert.equal(pdf.filename, "laporan-keuangan-kopi-onyxa-2026-12-01-sd-2026-12-31.pdf");
  assert.equal(pdf.mimeType, "application/pdf");
  assert.equal(Buffer.from(pdf.base64, "base64").toString("ascii"), "%PDF-BYTES");
});

test("sendPeriodReportEmail attaches xlsx, pdf, or omits attachment when none", async () => {
  const { sendPeriodReportEmail } = await import("./report-service");
  sentMessages.length = 0;
  mockRole = "OWNER";

  const withXlsx = await sendPeriodReportEmail(
    "biz-1",
    "user-1",
    {
      recipientEmail: "Akuntan@Example.com",
      start: "2026-12-01",
      end: "2026-12-31",
      note: "Rekap Desember",
      attachmentFormat: "xlsx",
    },
    new Date("2026-12-03T10:00:00Z"),
  );
  assert.equal(withXlsx.recipientEmail, "akuntan@example.com");
  assert.match(withXlsx.filename ?? "", /\.xlsx$/);
  assert.equal(sentMessages[0].attachments?.length, 1);

  await sendPeriodReportEmail(
    "biz-1",
    "user-1",
    {
      recipientEmail: "partner@example.com",
      start: "2026-12-01",
      end: "2026-12-31",
      note: "",
      attachmentFormat: "pdf",
    },
    new Date("2026-12-03T10:00:00Z"),
  );
  assert.match(sentMessages[1].attachments?.[0]?.filename ?? "", /\.pdf$/);

  const withoutAttachment = await sendPeriodReportEmail(
    "biz-1",
    "user-1",
    {
      recipientEmail: "owner@example.com",
      start: "2026-12-01",
      end: "2026-12-31",
      note: "",
      attachmentFormat: "none",
    },
    new Date("2026-12-03T10:00:00Z"),
  );
  assert.equal(withoutAttachment.filename, null);
  assert.equal(sentMessages[2].attachments, undefined);
});
