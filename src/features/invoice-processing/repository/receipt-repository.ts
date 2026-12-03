import "server-only";
import { randomUUID } from "node:crypto";
import { getPrisma } from "@/lib/prisma";
import type { DatabaseClient } from "@/lib/database-transaction";
import type {
  BaseUnit,
  CatalogItem,
  ReceiptLineToSave,
} from "../types/scan";

// Stores reviewed receipts, their supplier and the catalog items they mention.
// Every query is scoped to the business.

/** Finds the supplier by its normalized name, or creates it. Returns its ID. */
export async function findOrCreateSupplier(
  businessId: string,
  name: string,
  nameKey: string,
  db: DatabaseClient = getPrisma(),
): Promise<string> {
  const supplier = await db.supplier.upsert({
    where: { businessId_nameKey: { businessId, nameKey } },
    create: { businessId, name, nameKey },
    update: { archivedAt: null },
    select: { id: true },
  });
  return supplier.id;
}

export async function findActiveItemById(businessId: string, id: string, db: DatabaseClient = getPrisma()): Promise<CatalogItem | null> {
  return db.item.findFirst({ where: { businessId, id, archivedAt: null }, select: { id: true, name: true, baseUnit: true, category: true } });
}

/** Finds a catalog item by its own name or by one of its other names (aliases). */
export async function findItemByNameKey(
  businessId: string,
  nameKey: string,
  db: DatabaseClient = getPrisma(),
): Promise<CatalogItem | null> {
  const byName = await db.item.findUnique({
    where: { businessId_nameKey: { businessId, nameKey } },
    select: { id: true, name: true, baseUnit: true, category: true, archivedAt: true },
  });
  if (byName) {
    if (byName.archivedAt !== null) {
      await db.item.update({
        where: { id: byName.id },
        data: { archivedAt: null },
      });
    }
    return { id: byName.id, name: byName.name, baseUnit: byName.baseUnit, category: byName.category };
  }

  const byAlias = await db.itemAlias.findUnique({
    where: { businessId_nameKey: { businessId, nameKey } },
    select: {
      item: { select: { id: true, name: true, baseUnit: true, category: true, archivedAt: true } },
    },
  });
  if (byAlias?.item) {
    if (byAlias.item.archivedAt !== null) {
      await db.item.update({
        where: { id: byAlias.item.id },
        data: { archivedAt: null },
      });
    }
    return {
      id: byAlias.item.id,
      name: byAlias.item.name,
      baseUnit: byAlias.item.baseUnit,
      category: byAlias.item.category,
    };
  }
  return null;
}

export async function createItem(
  businessId: string,
  name: string,
  nameKey: string,
  baseUnit: BaseUnit,
  category: string | null = null,
  db: DatabaseClient = getPrisma(),
): Promise<CatalogItem> {
  return db.item.upsert({
    where: { businessId_nameKey: { businessId, nameKey } },
    create: { businessId, name, nameKey, baseUnit, category },
    update: { archivedAt: null, ...(category ? { category } : {}) },
    select: { id: true, name: true, baseUnit: true, category: true },
  });
}

export async function updateItemCategory(
  businessId: string,
  itemId: string,
  category: string,
  db: DatabaseClient = getPrisma(),
): Promise<void> {
  await db.item.updateMany({
    where: { businessId, id: itemId },
    data: { category },
  });
}

/** Remembers another name for an item. Does nothing if the name is already used. */
export async function saveItemAliasIfFree(
  businessId: string,
  itemId: string,
  name: string,
  nameKey: string,
  db: DatabaseClient = getPrisma(),
): Promise<void> {
  await db.itemAlias.createMany({
    data: [{ businessId, itemId, name, nameKey }],
    skipDuplicates: true,
  });
}

/**
 * Saves the receipt and all its lines as one confirmed (SAVED) receipt.
 * Call inside runInTransaction so the receipt and lines are saved together.
 */
export async function createSavedReceipt(
  receipt: {
    businessId: string;
    id?: string;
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
  },
  db: DatabaseClient = getPrisma(),
): Promise<string> {
  const receiptDate = new Date(`${receipt.receiptDate}T00:00:00.000Z`);
  const { id: receiptId } = await db.receipt.create({
    data: {
      businessId: receipt.businessId,
      id: receipt.id,
      createdByMemberId: receipt.createdByMemberId,
      supplierId: receipt.supplierId,
      supplierName: receipt.supplierName,
      receiptNumber: receipt.receiptNumber,
      // Receipt dates are calendar days (YYYY-MM-DD), stored as a DATE column.
      receiptDate,
      dueDate: receipt.dueDate ? new Date(`${receipt.dueDate}T00:00:00.000Z`) : null,
      status: "SAVED",
      total: receipt.total,
      discount: receipt.discount,
      tax: receipt.tax,
      shippingFee: receipt.shippingFee,
      serviceFee: receipt.serviceFee,
      notes: receipt.notes,
      overallConfidence: receipt.overallConfidence,
      imageUrl: receipt.imageUrl,
      confirmedAt: receipt.confirmedAt,
      paidAt: receipt.paidAt,
    },
    select: { id: true },
  });

  const lineRows = receipt.lines.map((line) => ({
    id: randomUUID(),
    line,
  }));

  await db.receiptLine.createMany({
    data: lineRows.map(({ id, line }) => ({
      id,
      businessId: receipt.businessId,
      receiptId,
      itemId: line.itemId,
      position: line.position,
      rawName: line.rawName,
      quantity: line.quantity,
      unit: line.unit,
      unitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      discount: line.discount,
      confidence: line.confidence,
      baseQuantity: line.baseQuantity,
      baseUnit: line.baseUnit,
    })),
  });

  const snapshotRows = lineRows.flatMap(({ id: receiptLineId, line }) => {
    if (
      line.currentStockBefore === null ||
      line.currentStockBefore === undefined ||
      line.baseQuantity === null
    ) {
      return [];
    }
    return [
      {
        businessId: receipt.businessId,
        itemId: line.itemId,
        recordedByMemberId: receipt.createdByMemberId,
        source: "INLINE_RESTOCK" as const,
        receiptLineId,
        countedQty: line.currentStockBefore,
        postEventStock: line.currentStockBefore + line.baseQuantity,
        recordedAt: receiptDate,
      },
    ];
  });

  if (snapshotRows.length > 0) {
    await db.stockSnapshot.createMany({ data: snapshotRows });
  }

  return receiptId;
}
