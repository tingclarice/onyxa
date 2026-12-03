"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireUser } from "@/features/auth/server";
import { requireActiveBusiness } from "@/features/business-management/server";
import type {
  SaveReceiptResult,
  ScanReceiptActionResult,
} from "../types/scan";
import { ReceiptDiscountError, ReceiptDraftError, ScanReceiptError } from "../types/scan";
import {
  TransactionError,
  UpdateTransactionInputSchema,
  UpdateTransactionSupplierInputSchema,
  type PayTransactionResult,
  type UpdateTransactionSupplierResult,
} from "../types/transactions";
import { confirmReceipt, deleteScanDraft, extractAndStoreDraft } from "../services/receipt-draft-service";
import {
  deleteBusinessTransaction,
  payBusinessTransaction,
  updateBusinessTransaction,
  updateBusinessTransactionSupplier,
} from "../services/transaction-service";

export async function scanReceiptAction(
  imageUrl?: unknown,
  replaceId?: string,
): Promise<ScanReceiptActionResult> {
  await requireUser();
  const { membership } = await requireActiveBusiness();

  const trace = startScanLog("galeri");
  if (typeof imageUrl !== "string" || !imageUrl) {
    return reportScanFailure(trace, new ScanReceiptError(
      "Alamat foto nota tidak valid. Pilih foto nota dari Cloudinary.", "cloudinary_image_invalid",
    ));
  }

  try {
    const id = z.uuid().optional().parse(replaceId);
    const result = await extractAndStoreDraft({ businessId: membership.businessId, memberId: membership.id }, imageUrl, trace.ref, id);
    revalidatePath("/scan");
    reportScanSuccess(trace);
    return { ok: true, result };
  } catch (error) {
    return reportScanFailure(trace, error);
  }
}

/**
 * Single-pass action: uploads the photo to Cloudinary AND extracts the receipt
 * with Gemini in parallel from the same in-memory bytes (no re-download needed).
 */
export async function uploadAndScanReceiptAction(
  formData: FormData,
): Promise<ScanReceiptActionResult> {
  await requireUser();
  const { membership } = await requireActiveBusiness();

  const trace = startScanLog("kamera");
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return reportScanFailure(trace, new ScanReceiptError("Pilih foto nota terlebih dahulu.", "unreadable_image"));
  }

  try {
    const result = await extractAndStoreDraft({ businessId: membership.businessId, memberId: membership.id }, file, trace.ref);
    revalidatePath("/scan");
    reportScanSuccess(trace);
    return { ok: true, result };
  } catch (error) {
    return reportScanFailure(trace, error);
  }
}

function startScanLog(source: "kamera" | "galeri") {
  const ref = crypto.randomUUID();
  console.info("[receipt-scan]", { ref, source, stage: "scan", outcome: "started" });
  return { ref, source, start: performance.now() };
}

function reportScanSuccess({ ref, source, start }: ReturnType<typeof startScanLog>) {
  console.info("[receipt-scan]", { ref, source, stage: "scan", outcome: "ok",
    durationMs: Math.round(performance.now() - start) });
}

function reportScanFailure({ ref, source, start }: ReturnType<typeof startScanLog>, error: unknown): ScanReceiptActionResult {
  const failure = error instanceof ScanReceiptError ? error : new ScanReceiptError(
    error instanceof ReceiptDraftError ? error.message : "Server gagal menyelesaikan pemrosesan nota. Gunakan referensi ini untuk memeriksa log server.",
    "scan_failed",
  );
  console.error("[receipt-scan]", { ref, source, stage: "scan", outcome: "failed",
    durationMs: Math.round(performance.now() - start), code: failure.code, reason: failure.message });
  return { ok: false, code: failure.code, message: `${failure.message} [${failure.code} · Ref ${ref}]` };
}

/** The "Simpan" button on the review screen. */
export async function saveReceiptAction(
  input: unknown,
): Promise<SaveReceiptResult> {
  await requireUser();
  const { membership } = await requireActiveBusiness();

  let saved: { receiptId: string; itemCount: number };
  try {
    saved = await confirmReceipt({ businessId: membership.businessId, memberId: membership.id }, input);
  } catch (error) {
    if (error instanceof z.ZodError)
      return {
        ok: false,
        message: error.issues[0]?.message ?? "Periksa data nota.",
      };
    if (error instanceof ScanReceiptError || error instanceof ReceiptDiscountError || error instanceof ReceiptDraftError)
      return { ok: false, message: error.message };
    console.error("[receipt] save failed");
    return {
      ok: false,
      message: "Nota belum bisa disimpan. Periksa koneksi lalu coba lagi.",
    };
  }

  // Items and the home-screen warnings depend on saved receipts.
  revalidatePath("/scan");
  revalidatePath("/barang");
  revalidatePath("/beranda");
  revalidatePath("/transaksi");
  return { ok: true, ...saved };
}

export async function discardDraftAction(id: string) {
  const { membership } = await requireActiveBusiness();
  try {
    await deleteScanDraft({ businessId: membership.businessId, memberId: membership.id }, z.uuid().parse(id));
  } catch {
    return { ok: false, message: "Draf belum berhasil dihapus. Coba lagi." } as const;
  }
  revalidatePath("/scan");
  return { ok: true } as const;
}

export async function payTransactionAction(
  receiptId: unknown,
): Promise<PayTransactionResult> {
  await requireUser();
  const { membership } = await requireActiveBusiness();

  let id: string;
  try {
    id = z.uuid().parse(receiptId);
    await payBusinessTransaction(membership.businessId, id);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { ok: false, message: "ID nota tidak valid." };
    }
    if (error instanceof TransactionError) {
      return { ok: false, message: error.message };
    }
    console.error("[receipt] pay failed");
    return {
      ok: false,
      message: "Status pembayaran belum bisa diperbarui. Coba lagi.",
    };
  }

  revalidatePath("/transaksi");
  revalidatePath(`/transaksi/${id}`);
  return { ok: true };
}

export async function updateTransactionSupplierAction(
  input: unknown,
): Promise<UpdateTransactionSupplierResult> {
  await requireUser();
  const { membership } = await requireActiveBusiness();

  const parsed = UpdateTransactionSupplierInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Data pemasok tidak valid.",
    };
  }

  let updated: { supplierName: string };
  try {
    updated = await updateBusinessTransactionSupplier(
      membership.businessId,
      parsed.data.receiptId,
      parsed.data.supplierName,
    );
  } catch (error) {
    if (error instanceof TransactionError) {
      return { ok: false, message: error.message };
    }
    console.error("[receipt] update supplier failed");
    return {
      ok: false,
      message: "Nama pemasok belum bisa diperbarui. Coba lagi.",
    };
  }

  revalidatePath("/transaksi");
  revalidatePath(`/transaksi/${parsed.data.receiptId}`);
  revalidatePath("/barang");
  revalidatePath("/beranda");
  return { ok: true, supplierName: updated.supplierName };
}

export async function updateTransactionAction(
  receiptId: unknown,
  input: unknown,
): Promise<PayTransactionResult> {
  await requireUser();
  const { membership } = await requireActiveBusiness();

  let id: string;
  try {
    id = z.uuid().parse(receiptId);
    const parsed = UpdateTransactionInputSchema.parse(input);
    await updateBusinessTransaction(membership.businessId, id, parsed);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { ok: false, message: error.issues[0]?.message ?? "Periksa data nota." };
    }
    if (error instanceof TransactionError) {
      return { ok: false, message: error.message };
    }
    console.error("[receipt] update failed");
    return { ok: false, message: "Nota belum bisa diperbarui. Coba lagi." };
  }

  revalidatePath("/transaksi");
  revalidatePath(`/transaksi/${id}`);
  revalidatePath("/beranda");
  return { ok: true };
}

export async function deleteTransactionAction(
  receiptId: unknown,
): Promise<PayTransactionResult> {
  await requireUser();
  const { membership } = await requireActiveBusiness();

  let id: string;
  try {
    id = z.uuid().parse(receiptId);
    await deleteBusinessTransaction(membership.businessId, id);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return { ok: false, message: "ID nota tidak valid." };
    }
    if (error instanceof TransactionError) {
      return { ok: false, message: error.message };
    }
    console.error("[receipt] delete failed");
    return { ok: false, message: "Nota belum bisa dihapus. Coba lagi." };
  }

  revalidatePath("/transaksi");
  revalidatePath("/barang");
  revalidatePath("/beranda");
  return { ok: true };
}
