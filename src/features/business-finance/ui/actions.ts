"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireActiveBusiness, requireBusinessOwner } from "@/features/business-management/server";
import {
  deleteIncomeSettlement,
  saveIncomeSettlement,
  updateIncomeSettlement,
} from "../services/finance-service";
import { exportPeriodReportFile, sendPeriodReportEmail } from "../services/report-service";
import {
  ReportExportError,
  SettlementError,
  exportReportFileSchema,
  sendReportEmailSchema,
  settlementSchema,
  type ExportFormat,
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

export async function updateSettlementAction(form: FormData) {
  const { actor, membership } = await requireActiveBusiness();
  const result = settlementSchema.safeParse({
    id: form.get("id"),
    date: form.get("date"),
    cash: Number(form.get("cash")),
    qris: Number(form.get("qris")),
  });
  if (!result.success) {
    return {
      ok: false,
      message: "Isi tanggal yang valid dan nominal setoran positif dengan maksimal dua angka desimal.",
    } as const;
  }
  try {
    await updateIncomeSettlement(membership.businessId, actor.id, result.data);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof SettlementError ? error.message : "Setoran belum dapat diperbarui. Coba lagi.",
    } as const;
  }
  revalidatePath("/pemasukan");
  revalidatePath("/beranda");
  return { ok: true } as const;
}

export async function deleteSettlementAction(id: unknown) {
  const { actor, membership } = await requireActiveBusiness();
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) {
    return { ok: false, message: "ID setoran tidak valid." } as const;
  }
  try {
    await deleteIncomeSettlement(membership.businessId, actor.id, parsed.data);
  } catch (error) {
    return {
      ok: false,
      message: error instanceof SettlementError ? error.message : "Setoran belum dapat dihapus. Coba lagi.",
    } as const;
  }
  revalidatePath("/pemasukan");
  revalidatePath("/beranda");
  return { ok: true } as const;
}

export async function exportReportFileAction(input: {
  start: string;
  end: string;
  format: ExportFormat;
}) {
  const { actor, membership } = await requireBusinessOwner();
  const parsed = exportReportFileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Permintaan ekspor laporan tidak valid.",
    } as const;
  }
  try {
    const file = await exportPeriodReportFile(membership.businessId, actor.id, parsed.data);
    return {
      ok: true,
      filename: file.filename,
      mimeType: file.mimeType,
      base64: file.base64,
    } as const;
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof ReportExportError
          ? error.message
          : "File laporan belum dapat dibuat. Coba lagi.",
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
    attachmentFormat: form.get("attachmentFormat") ?? "xlsx",
  });
  if (!parsed.success) {
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.message ??
        "Periksa alamat email tujuan dan periode laporan.",
    } as const;
  }
  try {
    const result = await sendPeriodReportEmail(membership.businessId, actor.id, parsed.data);
    return { ok: true, recipientEmail: result.recipientEmail } as const;
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof ReportExportError
          ? error.message
          : "Email laporan belum dapat dikirim. Coba lagi.",
    } as const;
  }
}
