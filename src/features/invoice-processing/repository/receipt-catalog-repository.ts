import "server-only";
import type { DatabaseClient } from "@/lib/database-transaction";
import { getPostgres } from "@/lib/prisma";
import type { ReceiptCatalogItem, ReceiptSupplier } from "../types/scan";

export async function listActiveReceiptCatalog(businessId: string, db: DatabaseClient = getPostgres()): Promise<ReceiptCatalogItem[]> {
  const items = await db.item.findMany({
    where: { businessId, archivedAt: null },
    select: { id: true, name: true, baseUnit: true, category: true, aliases: { select: { name: true } } },
    orderBy: { name: "asc" },
  });
  return items.map(({ aliases, ...item }) => ({ ...item, aliases: aliases.map((alias) => alias.name) }));
}

export async function listActiveReceiptSuppliers(
  businessId: string,
  db: DatabaseClient = getPostgres(),
): Promise<ReceiptSupplier[]> {
  return db.supplier.findMany({
    where: { businessId, archivedAt: null },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}
