import "server-only";

import { getPrisma } from "@/lib/prisma";
import type { DatabaseClient } from "@/lib/database-transaction";
import type {
  ReceiptTransaction,
  TransactionDetail,
  UpdateTransactionInput,
} from "../types/transactions";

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
      select: { id: true, receiptNumber: true, receiptDate: true, dueDate: true, supplierName: true, status: true, paidAt: true, total: true },
    });

    for (const row of rows) {
      receipts.push({
        id: row.id,
        receiptNumber: row.receiptNumber ?? null,
        date: row.receiptDate.toISOString().slice(0, 10),
        dueDate: row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null,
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
      supplierName: true, receiptNumber: true, receiptDate: true, dueDate: true, discount: true,
      tax: true, shippingFee: true, serviceFee: true, notes: true, total: true, imageUrl: true,
      confirmedAt: true, createdAt: true, paidAt: true, createdByMemberId: true,
    },
  });
  if (!row) return null;
  let createdByName: string | null = null;
  if (row.createdByMemberId) {
    const member = await db.businessMember.findFirst({
      where: { businessId, id: row.createdByMemberId },
      select: { userId: true, email: true },
    });
    if (member) {
      const user = await db.user.findUnique({
        where: { id: member.userId },
        select: { name: true, email: true },
      });
      createdByName = user?.name?.trim() || user?.email || member.email || null;
    }
  }
  const lines: TransactionDetail["lines"] = [];
  for (let skip = 0; ; skip += BATCH_SIZE) {
    const batch = await db.receiptLine.findMany({
      where: { businessId, receiptId: id },
      orderBy: { position: "asc" },
      skip,
      take: BATCH_SIZE,
      select: {
        position: true, rawName: true, item: { select: { name: true } }, quantity: true, unit: true,
        unitPrice: true, discount: true, lineTotal: true, expenseCategory: true,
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
        expenseCategory: line.expenseCategory ?? null,
      });
    }
    if (batch.length < BATCH_SIZE) break;
  }
  return {
    supplierName: row.supplierName,
    receiptNumber: row.receiptNumber ?? null,
    date: row.receiptDate.toISOString().slice(0, 10),
    dueDate: row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null,
    discount: Number(row.discount),
    tax: Number(row.tax ?? 0),
    shippingFee: Number(row.shippingFee ?? 0),
    serviceFee: Number(row.serviceFee ?? 0),
    notes: row.notes ?? null,
    total: row.total.toNumber(),
    subtotal: lines.reduce((sum, line) => sum + Math.round(line.lineTotal * 100), 0) / 100,
    imageUrl: row.imageUrl,
    createdByName,
    confirmedAt: (row.confirmedAt ?? row.createdAt)?.toISOString() ?? null,
    paidAt: row.paidAt?.toISOString() ?? null,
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

export async function updateReceiptForBusiness(
  businessId: string,
  id: string,
  input: UpdateTransactionInput,
  now: Date,
  db: DatabaseClient = getPrisma(),
): Promise<"updated" | "not-found"> {
  const existing = await db.receipt.findUnique({
    where: { businessId_id: { businessId, id } },
    select: { paidAt: true },
  });
  if (!existing) return "not-found";

  await db.receipt.update({
    where: { businessId_id: { businessId, id } },
    data: {
      supplierName: input.supplierName.trim(),
      receiptNumber: input.receiptNumber?.trim() || null,
      receiptDate: new Date(`${input.date}T00:00:00.000Z`),
      dueDate: input.dueDate?.trim() ? new Date(`${input.dueDate.trim()}T00:00:00.000Z`) : null,
      notes: input.notes?.trim() || null,
      paidAt: input.isPaid ? (existing.paidAt ?? now) : null,
    },
  });
  return "updated";
}

export async function deleteReceiptForBusiness(
  businessId: string,
  id: string,
  db: DatabaseClient = getPrisma(),
): Promise<"deleted" | "not-found"> {
  const existing = await db.receipt.findUnique({
    where: { businessId_id: { businessId, id } },
    select: { id: true },
  });
  if (!existing) return "not-found";

  const lines = await db.receiptLine.findMany({
    where: { businessId, receiptId: id },
    select: { id: true },
  });
  const lineIds = lines.map((line) => line.id);
  if (lineIds.length > 0) {
    await db.stockSnapshot.deleteMany({
      where: { businessId, receiptLineId: { in: lineIds } },
    });
  }
  await db.receipt.delete({
    where: { businessId_id: { businessId, id } },
  });
  return "deleted";
}
