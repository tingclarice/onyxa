import { runInTransaction } from "@/lib/database-transaction";
import { normalizeNameKey } from "../core/receipt-line-rules";
import {
  deleteReceiptForBusiness,
  findTransactionForBusiness,
  listReceiptsForBusiness,
  markReceiptPaidForBusiness,
  updateReceiptForBusiness,
  updateReceiptSupplierForBusiness,
} from "../repository/receipt-transaction-repository";
import {
  TransactionError,
  UpdateTransactionInputSchema,
  type UpdateTransactionInput,
} from "../types/transactions";

export async function getBusinessTransactions(businessId: string) {
  return listReceiptsForBusiness(businessId);
}

export async function getBusinessTransaction(businessId: string, id: string) {
  return findTransactionForBusiness(businessId, id);
}

export async function payBusinessTransaction(
  businessId: string,
  id: string,
  now: Date = new Date(),
) {
  const outcome = await markReceiptPaidForBusiness(businessId, id, now);
  if (outcome === "not-found") {
    throw new TransactionError("Nota tidak ditemukan.");
  }
}

export async function updateBusinessTransactionSupplier(
  businessId: string,
  id: string,
  supplierName: string,
): Promise<{ supplierName: string }> {
  const trimmed = supplierName.trim();
  const nameKey = normalizeNameKey(trimmed);
  if (!nameKey) {
    throw new TransactionError("Nama pemasok harus diisi.");
  }
  const updated = await runInTransaction((db) =>
    updateReceiptSupplierForBusiness(businessId, id, trimmed, nameKey, db),
  );
  if (!updated) {
    throw new TransactionError("Nota tidak ditemukan.");
  }
  return updated;
}

export async function updateBusinessTransaction(
  businessId: string,
  id: string,
  input: UpdateTransactionInput,
  now: Date = new Date(),
) {
  const validated = UpdateTransactionInputSchema.parse(input);
  const outcome = await updateReceiptForBusiness(businessId, id, validated, now);
  if (outcome === "not-found") {
    throw new TransactionError("Nota tidak ditemukan.");
  }
}

export async function deleteBusinessTransaction(businessId: string, id: string) {
  const outcome = await runInTransaction((db) =>
    deleteReceiptForBusiness(businessId, id, db),
  );
  if (outcome === "not-found") {
    throw new TransactionError("Nota tidak ditemukan.");
  }
}
