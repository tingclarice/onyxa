import {
  StockOpnameError,
  type CreateStockOpnameInput,
  type OpnameAuditResult,
  type StockSnapshotRecord,
} from "../types/inventory";
import {
  calculateOpnameAudit,
  getNextOpnameAllowedAt,
  sortSnapshotsChronologically,
} from "../core/speedflow-rules";
import { findItemPurchaseHistory } from "../repository/purchase-history-repository";
import {
  activeItemExists,
  createStandaloneStockSnapshot,
  listStockSnapshotsForItem,
} from "../repository/stock-snapshot-repository";

export interface StockOpnameActor {
  businessId: string;
  memberId: string;
}

/**
 * Records a standalone physical shelf count (Stock Opname) for an item.
 * Enforces a 24-hour cooldown between opnames for the same item and prevents
 * duplicate standalone opnames on the same date.
 */
export async function recordStandaloneStockOpname(
  actor: StockOpnameActor,
  input: CreateStockOpnameInput,
  now: Date = new Date(),
): Promise<{ snapshot: StockSnapshotRecord; audit: OpnameAuditResult | null }> {
  const exists = await activeItemExists(actor.businessId, input.itemId);
  if (!exists) {
    throw new StockOpnameError("Barang tidak ditemukan di katalog usaha aktif.");
  }

  const existingSnapshots = await listStockSnapshotsForItem(actor.businessId, input.itemId);
  if (getNextOpnameAllowedAt(existingSnapshots, now) !== null) {
    throw new StockOpnameError(
      "Stock opname untuk barang ini baru dicatat. Tunggu 24 jam sebelum mencatat ulang.",
    );
  }
  if (
    existingSnapshots.some(
      (snapshot) =>
        snapshot.source === "STANDALONE_OPNAME" &&
        snapshot.recordedAt.slice(0, 10) === input.recordedAt,
    )
  ) {
    throw new StockOpnameError("Stock opname untuk tanggal ini sudah tercatat.");
  }

  const recordedAt = new Date(`${input.recordedAt}T00:00:00.000Z`);
  const snapshot = await createStandaloneStockSnapshot({
    businessId: actor.businessId,
    itemId: input.itemId,
    recordedByMemberId: actor.memberId,
    countedQty: input.countedQty,
    recordedAt,
  });

  const [snapshots, history] = await Promise.all([
    listStockSnapshotsForItem(actor.businessId, input.itemId),
    findItemPurchaseHistory(actor.businessId, input.itemId),
  ]);

  const sorted = sortSnapshotsChronologically(snapshots);
  const index = sorted.findIndex((entry) => entry.id === snapshot.id);
  const previous = index > 0 ? sorted[index - 1] : null;
  const audit =
    previous !== null
      ? calculateOpnameAudit(previous, snapshot, history?.restocks ?? [])
      : null;

  return { snapshot, audit };
}
