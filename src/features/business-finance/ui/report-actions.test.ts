import assert from "node:assert/strict";
import { mock, test } from "node:test";

mock.module("server-only", {});
mock.module("next/cache", { namedExports: { revalidatePath: () => {} } });

let currentRole: "OWNER" | "STAFF" = "OWNER";
let shouldFailSmtp = false;

mock.module("@/features/business-management/server", {
  namedExports: {
    requireActiveBusiness: async () => ({
      actor: { id: "user-1", email: "owner@example.com" },
      membership: { businessId: "biz-1", role: currentRole },
    }),
    requireBusinessOwner: async () => {
      if (currentRole !== "OWNER") {
        throw new Error("redirect:/scan");
      }
      return {
        actor: { id: "user-1", email: "owner@example.com" },
        membership: { businessId: "biz-1", role: "OWNER" },
      };
    },
  },
});

mock.module("../services/finance-service", {
  namedExports: {
    saveIncomeSettlement: async () => {},
  },
});

mock.module("../services/report-service", {
  namedExports: {
    exportPeriodReportCsv: async () => ({
      filename: "laporan-keuangan-onyxa-2026-12-01-sd-2026-12-31.csv",
      csv: "\uFEFFLAPORAN",
    }),
    sendPeriodReportEmail: async (_biz: string, _user: string, input: { recipientEmail: string }) => {
      if (shouldFailSmtp) {
        throw new Error("raw smtp secret should not leak");
      }
      return {
        recipientEmail: input.recipientEmail,
        filename: "laporan.csv",
      };
    },
  },
});

test("exportReportCsvAction validates period, checks owner role, and returns csv payload", async () => {
  const { exportReportCsvAction } = await import("./actions");

  currentRole = "STAFF";
  await assert.rejects(
    exportReportCsvAction({ start: "2026-12-01", end: "2026-12-31" }),
    /redirect:\/scan/,
  );

  currentRole = "OWNER";
  const invalid = await exportReportCsvAction({ start: "2026-12-31", end: "2026-12-01" });
  assert.equal(invalid.ok, false);

  const valid = await exportReportCsvAction({ start: "2026-12-01", end: "2026-12-31" });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.match(valid.filename, /\.csv$/);
    assert.match(valid.csv, /LAPORAN/);
  }
});

test("sendReportEmailAction validates form input and masks unexpected errors", async () => {
  const { sendReportEmailAction } = await import("./actions");
  currentRole = "OWNER";

  const badForm = new FormData();
  badForm.set("recipientEmail", "not-an-email");
  badForm.set("start", "2026-12-01");
  badForm.set("end", "2026-12-31");
  const badResult = await sendReportEmailAction(badForm);
  assert.equal(badResult.ok, false);

  const goodForm = new FormData();
  goodForm.set("recipientEmail", "Partner@Example.com");
  goodForm.set("start", "2026-12-01");
  goodForm.set("end", "2026-12-31");
  goodForm.set("includeCsv", "on");

  shouldFailSmtp = true;
  const failed = await sendReportEmailAction(goodForm);
  assert.equal(failed.ok, false);
  if (!failed.ok) {
    assert.doesNotMatch(failed.message, /raw smtp secret/);
  }

  shouldFailSmtp = false;
  const sent = await sendReportEmailAction(goodForm);
  assert.deepEqual(sent, { ok: true, recipientEmail: "partner@example.com" });
});
