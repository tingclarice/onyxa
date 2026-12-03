import { runInTransaction } from "@/lib/database-transaction";
import {
  deleteReceiptForBusiness,
  findTransactionForBusiness,
  listReceiptsForBusiness,
  markReceiptPaidForBusiness,
  updateReceiptForBusiness,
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
