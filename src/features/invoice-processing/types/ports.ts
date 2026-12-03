import type {
  BaseUnit,
  CatalogItem,
  ReceiptLineToSave,
} from "./scan";

export interface ReceiptImageUrlValidator {
  isValid(imageUrl: string): boolean;
}

export interface SavedReceiptRecord {
  createdByMemberId: string;
  supplierId: string;
  supplierName: string;
  receiptNumber: string | null;
  receiptDate: string;
  dueDate: string | null;
  total: number;
  discount: number;
  tax: number;
  shippingFee: number;
  serviceFee: number;
  notes: string | null;
  overallConfidence: number;
  imageUrl: string | null;
  confirmedAt: Date;
  paidAt: Date | null;
  lines: (ReceiptLineToSave & { itemId: string })[];
}

export interface ReceiptSaveTransaction {
  findOrCreateSupplier(name: string, nameKey: string): Promise<string>;
  findActiveItemById(id: string): Promise<CatalogItem | null>;
  findItemByNameKey(nameKey: string): Promise<CatalogItem | null>;
  createItem(
    name: string,
    nameKey: string,
    baseUnit: BaseUnit,
    category?: string | null,
  ): Promise<CatalogItem>;
  updateItemCategory?(itemId: string, category: string): Promise<void>;
  saveItemAliasIfFree(
    itemId: string,
    name: string,
    nameKey: string,
  ): Promise<void>;
  createSavedReceipt(receipt: SavedReceiptRecord): Promise<string>;
}

export interface ReceiptSaveRepository {
  withBusinessTransaction<T>(
    businessId: string,
    operation: (transaction: ReceiptSaveTransaction) => Promise<T>,
  ): Promise<T>;
}
