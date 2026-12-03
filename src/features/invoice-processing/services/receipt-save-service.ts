import {
  ScanReceiptError,
  ReceiptDraftError,
  ReceiptDiscountError,
  SaveReceiptInputSchema,
  type CatalogItem,
  type ReceiptLineToSave,
  type ScanReceiptItem,
  type SaveReceiptInput,
} from "../types/scan";
import type {
  ReceiptImageUrlValidator,
  ReceiptSaveRepository,
  ReceiptSaveTransaction,
} from "../types/ports";
import {
  chooseItemName,
  convertToBaseUnit,
  normalizeNameKey,
  quantityInItemUnit,
  shouldSaveAlias,
} from "../core/receipt-line-rules";

import {
  calculateNetLineTotal,
  calculateReceiptTotal,
  getLineDiscountError,
  getReceiptDiscountError,
  hasReceiptAdjustments,
  sumLineTotals,
} from "../core/receipt-review-rules";

/** Who is saving, and for which business (from the trusted session). */
export interface ReceiptSaver {
  businessId: string;
  memberId: string;
}

/**
 * The user pressed "Simpan" on a reviewed receipt.
 * Saves the supplier, the receipt and every line, matching each line to a
 * catalog item (creating new items when needed). Everything is saved
 * together or not at all. Returns the new receipt ID.
 */
export async function saveReviewedReceipt(
  saver: ReceiptSaver,
  input: unknown,
  dependencies: {
    readonly repository: ReceiptSaveRepository;
    readonly imageUrlValidator: ReceiptImageUrlValidator;
  },
  now: Date = new Date(),
): Promise<{ receiptId: string; itemCount: number }> {
  const reviewed = validateReceiptForSaving(input, dependencies.imageUrlValidator);
  return dependencies.repository.withBusinessTransaction(saver.businessId, (transaction) =>
    saveReceiptInTransaction(saver, reviewed, transaction, now),
  );
}

export function validateReceiptForSaving(input: unknown, imageUrlValidator: ReceiptImageUrlValidator) {
  const reviewed = SaveReceiptInputSchema.parse(input);
  const { receipt, imageUrl } = reviewed;
  for (const item of receipt.items) {
    const error = getLineDiscountError(item);
    if (error) throw new ReceiptDiscountError(error);
  }
  const error = getReceiptDiscountError(sumLineTotals(receipt.items), receipt.discount);
  if (error) throw new ReceiptDiscountError(error);
  if (imageUrl && !imageUrlValidator.isValid(imageUrl)) {
    throw new ScanReceiptError(
      "Alamat foto Cloudinary tidak valid.",
      "cloudinary_image_invalid",
    );
  }
  return reviewed;
}

export async function saveReceiptInTransaction(
  saver: ReceiptSaver,
  { receipt, imageUrl }: SaveReceiptInput,
  transaction: ReceiptSaveTransaction,
  now: Date = new Date(),
) {
  // 2. The supplier.
  const supplierName = receipt.supplier_name.trim();
  const supplierId = await transaction.findOrCreateSupplier(
    supplierName,
    normalizeNameKey(supplierName),
  );

  // 3. Each line → a catalog item and a quantity in the item's unit.
  const lines: (ReceiptLineToSave & { itemId: string })[] = [];
  const itemIds = new Set<string>();
  for (const [index, line] of receipt.items.entries()) {
    const item = await findOrCreateItemForLine(line, transaction);
    const baseQuantity = quantityInItemUnit(
      line.qty,
      line.unit,
      item.baseUnit,
    );
    const currentStockBefore = line.current_stock_before ?? null;
    if (currentStockBefore !== null && baseQuantity === null) {
      throw new ReceiptDraftError(
        `Sisa stok untuk "${item.name}" tidak dapat dicatat karena satuan "${line.unit}" tidak sesuai dengan satuan dasar ${item.baseUnit.toLowerCase()}.`,
      );
    }
    itemIds.add(item.id);
    lines.push({
      position: index + 1,
      rawName: line.raw_name,
      itemName: item.name,
      itemId: item.id,
      quantity: line.qty,
      unit: line.unit,
      unitPrice: line.unit_price,
      lineTotal: calculateNetLineTotal(line),
      discount: line.discount ?? 0,
      confidence: line.confidence,
      baseQuantity,
      baseUnit: baseQuantity === null ? null : item.baseUnit,
      currentStockBefore,
    });
  }

  // 4. The receipt itself.
  const charges = {
    tax: receipt.tax ?? 0,
    shipping_fee: receipt.shipping_fee ?? 0,
    service_fee: receipt.service_fee ?? 0,
  };
  const receiptId = await transaction.createSavedReceipt({
    createdByMemberId: saver.memberId,
    supplierId,
    supplierName,
    receiptNumber: receipt.receipt_number?.trim() || null,
    receiptDate: receipt.date,
    dueDate: receipt.due_date?.trim() || null,
    total: hasReceiptAdjustments(receipt)
      ? calculateReceiptTotal(receipt.items, receipt.discount, charges)
      : receipt.total,
    discount: receipt.discount ?? 0,
    tax: charges.tax,
    shippingFee: charges.shipping_fee,
    serviceFee: charges.service_fee,
    notes: receipt.notes?.trim() || null,
    overallConfidence: receipt.overall_confidence,
    imageUrl: imageUrl ?? null,
    confirmedAt: now,
    paidAt: receipt.is_paid ? now : null,
    lines,
  });

  return { receiptId, itemCount: itemIds.size };
}

/**
 * Finds the catalog item for a receipt line, or creates it.
 * A new item gets the base unit of this first purchase (kg, liter or pcs).
 * When the receipt name differs from the item name, it is remembered as an
 * alias, so the next receipt with that name matches automatically.
 */
async function findOrCreateItemForLine(
  line: ScanReceiptItem,
  transaction: ReceiptSaveTransaction,
): Promise<CatalogItem> {
  const itemName = chooseItemName(line);
  const itemKey = normalizeNameKey(itemName);
  const category = line.category?.trim() || null;

  let item = line.catalog_item_id
    ? await transaction.findActiveItemById(line.catalog_item_id)
    : await transaction.findItemByNameKey(itemKey);
  if (line.catalog_item_id && !item) {
    throw new ReceiptDraftError("Barang pilihan sudah tidak tersedia di katalog usaha ini. Pilih ulang barang pada nota.");
  }
  if (!item) {
    const { baseUnit } = convertToBaseUnit(line.qty, line.unit);
    item = await transaction.createItem(itemName, itemKey, baseUnit, category);
  } else if (category && category !== (item.category ?? null) && transaction.updateItemCategory) {
    await transaction.updateItemCategory(item.id, category);
  }

  if (shouldSaveAlias(line.raw_name, item.name)) {
    const rawName = line.raw_name.trim();
    await transaction.saveItemAliasIfFree(
      item.id,
      rawName,
      normalizeNameKey(rawName),
    );
  }

  return item;
}
