import type {
  ItemMovement,
  ItemMovementDetail,
  ItemPurchaseHistory,
  RestockEvent,
  StockSnapshotRecord,
} from "../types/inventory";
import {
  calculateAverageUnitPrice,
  combineSameDayPurchases,
  toLocalDateKey,
} from "../core/burn-rate-rules";
import {
  SLOW_MOVING_DOH_DAYS,
  buildSegmentChain,
  calculateLiveSpeedflow,
  calculateOpnameAuditHistory,
  classifyStoreFsn,
  compareByFsnUrgency,
  getNextOpnameAllowedAt,
  sortSnapshotsChronologically,
} from "../core/speedflow-rules";
import {
  archiveItem,
  listItemPurchaseHistories,
} from "../repository/purchase-history-repository";
import {
  listStockSnapshotsForBusiness,
} from "../repository/stock-snapshot-repository";

/** Archives (deletes from active catalog) one item of the business. */
export async function deleteCatalogItem(
  businessId: string,
  itemId: string,
  now: Date = new Date(),
): Promise<boolean> {
  return archiveItem(businessId, itemId, now);
}

/** Every item of the business with its unified speedflow and FSN status, urgent items first. */
export async function getItemMovements(
  businessId: string,
  now: Date = new Date(),
  slowMovingDohDays: number = SLOW_MOVING_DOH_DAYS,
): Promise<ItemMovement[]> {
  const [histories, allSnapshots] = await Promise.all([
    listItemPurchaseHistories(businessId),
    listStockSnapshotsForBusiness(businessId),
  ]);
  return buildStoreItemMovements(histories, allSnapshots, now, slowMovingDohDays);
}

/** Only DEAD_STOCK or SLOW_MOVING items (for warning lists). */
export async function getSlowingItems(
  businessId: string,
  now: Date = new Date(),
  slowMovingDohDays: number = SLOW_MOVING_DOH_DAYS,
): Promise<ItemMovement[]> {
  const movements = await getItemMovements(businessId, now, slowMovingDohDays);
  return movements.filter(
    (movement) =>
      movement.fsn.status === "DEAD_STOCK" || movement.fsn.status === "SLOW_MOVING",
  );
}

/** One item with its unified speedflow, store-calibrated FSN, opname history, and audits. Null if not found. */
export async function getItemMovementDetail(
  businessId: string,
  itemId: string,
  now: Date = new Date(),
  slowMovingDohDays: number = SLOW_MOVING_DOH_DAYS,
): Promise<ItemMovementDetail | null> {
  const [histories, allSnapshots] = await Promise.all([
    listItemPurchaseHistories(businessId),
    listStockSnapshotsForBusiness(businessId),
  ]);
  const history = histories.find((entry) => entry.itemId === itemId);
  if (!history) return null;

  const movements = buildStoreItemMovements(histories, allSnapshots, now, slowMovingDohDays);
  const movement = movements.find((entry) => entry.itemId === itemId);
  if (!movement) return null;

  const itemSnapshots = allSnapshots.filter((snapshot) => snapshot.itemId === itemId);
  const restocks = resolveRestockEvents(history);
  const purchases = combineSameDayPurchases(history.purchases).reverse();
  const sortedSnapshots = sortSnapshotsChronologically(itemSnapshots);
  const audits = calculateOpnameAuditHistory(sortedSnapshots, restocks);
  const allSegments = buildSegmentChain(restocks, itemSnapshots, toLocalDateKey(now)).segments;
  const nextOpnameAllowedAt = getNextOpnameAllowedAt(itemSnapshots, now);

  return {
    ...movement,
    purchases,
    snapshots: [...sortedSnapshots].reverse(),
    audits,
    allSegments,
    nextOpnameAllowedAt,
  };
}

function buildStoreItemMovements(
  histories: ItemPurchaseHistory[],
  allSnapshots: StockSnapshotRecord[],
  now: Date,
  slowMovingDohDays: number,
): ItemMovement[] {
  const snapshotsByItem = new Map<string, StockSnapshotRecord[]>();
  for (const snapshot of allSnapshots) {
    const list = snapshotsByItem.get(snapshot.itemId) ?? [];
    list.push(snapshot);
    snapshotsByItem.set(snapshot.itemId, list);
  }

  const computed = histories.map((history) => {
    const snapshots = snapshotsByItem.get(history.itemId) ?? [];
    const restocks = resolveRestockEvents(history);
    const speedflow = calculateLiveSpeedflow(restocks, snapshots, now);
    return { history, snapshots, restocks, speedflow };
  });

  const fsnByItem = classifyStoreFsn(
    computed.map(({ history, snapshots, restocks, speedflow }) => ({
      itemId: history.itemId,
      speedflow,
      snapshots,
      restocks,
    })),
    now,
    { slowMovingDohDays },
  );

  const movements: ItemMovement[] = computed.map(({ history, restocks, speedflow }) => ({
    itemId: history.itemId,
    name: history.name,
    category: history.category,
    baseUnit: history.baseUnit,
    averageUnitPrice: calculateAverageUnitPrice(restocks),
    lastPurchase: history.lastPurchase,
    speedflow,
    fsn: fsnByItem.get(history.itemId) ?? {
      status: "NEEDS_COUNT",
      recommendedAction: "Cek stok fisik di rak",
    },
  }));

  return movements.sort(compareByFsnUrgency);
}

function resolveRestockEvents(history: ItemPurchaseHistory): RestockEvent[] {
  if (history.restocks) return history.restocks;
  return history.purchases.map((purchase, index) => ({
    receiptLineId: `legacy-${history.itemId}-${index}`,
    date: purchase.date,
    recordedAt: `${purchase.date}T00:00:00.000Z`,
    quantity: purchase.quantity,
    lineTotal: 0,
    createdAt: `${purchase.date}T00:00:00.000Z`,
  }));
}
