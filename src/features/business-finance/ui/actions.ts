"use server";

import { revalidatePath } from "next/cache";
import { requireActiveBusiness, requireBusinessOwner } from "@/features/business-management/server";
import { saveIncomeSettlement } from "../services/finance-service";
import { exportPeriodReportCsv, sendPeriodReportEmail } from "../services/report-service";
import {
  ReportExportError,
  SettlementError,
  reportPeriodSchema,
  sendReportEmailSchema,
  settlementSchema,
} from "../types/finance";

export async function saveSettlementAction(form: FormData) {
  const { actor, membership } = await requireActiveBusiness();
  const result = settlementSchema.safeParse({ id: form.get("id"), date: form.get("date"),
    cash: Number(form.get("cash")), qris: Number(form.get("qris")) });
  if (!result.success) return { ok: false, message: "Isi tanggal yang valid dan nominal setoran positif dengan maksimal dua angka desimal." } as const;
  try {
    await saveIncomeSettlement(membership.businessId, actor.id, result.data);
  } catch (error) {
    return { ok: false, message: error instanceof SettlementError ? error.message : "Setoran belum dapat disimpan. Coba lagi." } as const;
  }
  revalidatePath("/pemasukan");
  revalidatePath("/beranda");
  return { ok: true } as const;
}

export async function exportReportCsvAction(input: { start: string; end: string }) {
  const { actor, membership } = await requireBusinessOwner();
  const parsed = reportPeriodSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Periode ekspor tidak valid.",
    } as const;
  }
  try {
    const file = await exportPeriodReportCsv(membership.businessId, actor.id, parsed.data);
    return { ok: true, filename: file.filename, csv: file.csv } as const;
  } catch (error) {
    return {
      ok: false,
      message: error instanceof ReportExportError ? error.message : "Laporan CSV belum dapat dibuat. Coba lagi.",
    } as const;
  }
}

export async function sendReportEmailAction(form: FormData) {
  const { actor, membership } = await requireBusinessOwner();
  const parsed = sendReportEmailSchema.safeParse({
    recipientEmail: form.get("recipientEmail"),
    start: form.get("start"),
    end: form.get("end"),
    note: typeof form.get("note") === "string" ? form.get("note") : "",
    includeCsv: form.get("includeCsv") === "on" || form.get("includeCsv") === "true",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Periksa alamat email tujuan dan periode laporan.",
    } as const;
  }
  try {
    const result = await sendPeriodReportEmail(membership.businessId, actor.id, parsed.data);
    return { ok: true, recipientEmail: result.recipientEmail } as const;
  } catch (error) {
    return {
      ok: false,
      message: error instanceof ReportExportError ? error.message : "Email laporan belum dapat dikirim. Coba lagi.",
    } as const;
  }
}
