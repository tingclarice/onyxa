import "server-only";

import { runInPostgresTransaction, type DatabaseClient } from "@/lib/database-transaction";
import {
  createItem,
  createSavedReceipt,
  findActiveItemById,
  findItemByNameKey,
  findOrCreateSupplier,
  saveItemAliasIfFree,
  updateItemCategory,
} from "./receipt-repository";
import type {
  ReceiptSaveRepository,
  ReceiptSaveTransaction,
} from "../types/ports";

export const receiptSaveRepository: ReceiptSaveRepository = {
  withBusinessTransaction<T>(
    businessId: string,
    operation: (transaction: ReceiptSaveTransaction) => Promise<T>,
  ): Promise<T> {
    return runInPostgresTransaction((db) => operation(bindReceiptTransaction(businessId, db)));
  },
};

export function bindReceiptTransaction(businessId: string, db: DatabaseClient, receiptId?: string): ReceiptSaveTransaction {
  return {
    findOrCreateSupplier: (name, nameKey) => findOrCreateSupplier(businessId, name, nameKey, db),
    findActiveItemById: (id) => findActiveItemById(businessId, id, db),
    findItemByNameKey: (nameKey) => findItemByNameKey(businessId, nameKey, db),
    createItem: (name, nameKey, baseUnit, category) =>
      createItem(businessId, name, nameKey, baseUnit, category ?? null, db),
    updateItemCategory: (itemId, category) => updateItemCategory(businessId, itemId, category, db),
    saveItemAliasIfFree: (itemId, name, nameKey) => saveItemAliasIfFree(businessId, itemId, name, nameKey, db),
    createSavedReceipt: (receipt) => createSavedReceipt({ ...receipt, businessId, id: receiptId }, db),
  };
}
