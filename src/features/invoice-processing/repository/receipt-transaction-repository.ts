import "server-only";

import { getPrisma } from "@/lib/prisma";
import type { DatabaseClient } from "@/lib/database-transaction";
import type { ReceiptTransaction, TransactionDetail } from "../types/transactions";

const BATCH_SIZE = 100;

export async function listReceiptsForBusiness(
  businessId: string,
  db: DatabaseClient = getPrisma(),
): Promise<ReceiptTransaction[]> {
  const receipts: ReceiptTransaction[] = [];

  for (let skip = 0; ; skip += BATCH_SIZE) {
    const rows = await db.receipt.findMany({
      where: { businessId },
      orderBy: [{ receiptDate: "desc" }, { id: "desc" }],
      skip,
      take: BATCH_SIZE,
      select: { id: true, receiptDate: true, supplierName: true, status: true, paidAt: true, total: true },
    });

    for (const row of rows) {
      receipts.push({
        id: row.id,
        date: row.receiptDate.toISOString().slice(0, 10),
        supplierName: row.supplierName,
        status: row.status === "SAVED" ? "saved" : "needs-check",
        isPaid: row.paidAt !== null,
        total: row.total.toNumber(),
      });
    }
    if (rows.length < BATCH_SIZE) return receipts;
  }
}

export async function findTransactionForBusiness(
  businessId: string,
  id: string,
  db: DatabaseClient = getPrisma(),
): Promise<TransactionDetail | null> {
  const row = await db.receipt.findUnique({
    where: { businessId_id: { businessId, id } },
    select: {
      supplierName: true, receiptDate: true, discount: true, total: true, imageUrl: true,
    },
  });
  if (!row) return null;
  const lines: TransactionDetail["lines"] = [];
  for (let skip = 0; ; skip += BATCH_SIZE) {
    const batch = await db.receiptLine.findMany({
      where: { businessId, receiptId: id },
      orderBy: { position: "asc" },
      skip,
      take: BATCH_SIZE,
      select: {
        position: true, rawName: true, item: { select: { name: true } }, quantity: true, unit: true,
        unitPrice: true, discount: true, lineTotal: true,
      },
    });
    for (const line of batch) {
      lines.push({
        position: line.position,
        name: line.item?.name ?? line.rawName,
        printedName: line.rawName,
        quantity: line.quantity.toNumber(),
        unit: line.unit,
        unitPrice: line.unitPrice.toNumber(),
        discount: Number(line.discount),
        lineTotal: line.lineTotal.toNumber(),
      });
    }
    if (batch.length < BATCH_SIZE) break;
  }
  return {
    supplierName: row.supplierName,
    date: row.receiptDate.toISOString().slice(0, 10),
    discount: Number(row.discount),
    total: row.total.toNumber(),
    subtotal: lines.reduce((sum, line) => sum + Math.round(line.lineTotal * 100), 0) / 100,
    imageUrl: row.imageUrl,
    lines,
  };
}

export async function markReceiptPaidForBusiness(
  businessId: string,
  id: string,
  paidAt: Date,
  db: DatabaseClient = getPrisma(),
): Promise<"paid" | "already-paid" | "not-found"> {
  const existing = await db.receipt.findUnique({
    where: { businessId_id: { businessId, id } },
    select: { paidAt: true },
  });
  if (!existing) return "not-found";
  if (existing.paidAt !== null) return "already-paid";

  await db.receipt.update({
    where: { businessId_id: { businessId, id } },
    data: { paidAt },
  });
  return "paid";
}

export async function updateReceiptSupplierForBusiness(
  businessId: string,
  id: string,
  supplierName: string,
  nameKey: string,
  db: DatabaseClient = getPrisma(),
): Promise<{ supplierName: string } | null> {
  const existing = await db.receipt.findUnique({
    where: { businessId_id: { businessId, id } },
    select: { id: true },
  });
  if (!existing) return null;

  const supplier = await db.supplier.upsert({
    where: { businessId_nameKey: { businessId, nameKey } },
    create: { businessId, name: supplierName, nameKey },
    update: { archivedAt: null },
    select: { id: true, name: true },
  });

  await db.receipt.update({
    where: { businessId_id: { businessId, id } },
    data: { supplierId: supplier.id, supplierName: supplier.name },
  });
  return { supplierName: supplier.name };
}
