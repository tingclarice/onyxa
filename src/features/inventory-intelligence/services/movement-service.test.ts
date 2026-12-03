import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { ItemPurchaseHistory, StockSnapshotRecord } from "../types/inventory";

function item(name: string, dates: string[], quantity = 10): ItemPurchaseHistory {
  return {
    itemId: name.toLowerCase(),
    name,
    baseUnit: "KG",
    purchases: dates.map((date) => ({ date, quantity })),
    lastPurchase: null,
  };
}

const histories: ItemPurchaseHistory[] = [
  item("Gula", ["2026-10-15", "2026-10-20", "2026-10-25"]),
  {
    itemId: "tepung",
    name: "Tepung",
    baseUnit: "KG",
    purchases: [
      { date: "2026-10-05", quantity: 10 },
      { date: "2026-10-10", quantity: 10 },
      { date: "2026-10-25", quantity: 50 },
    ],
    lastPurchase: null,
  },
  item("Kopi", ["2026-10-28"], 10),
  item("Garam", ["2026-10-05"], 5),
];
const snapshots: StockSnapshotRecord[] = [
  {
    id: "snap-garam",
    itemId: "garam",
    source: "STANDALONE_OPNAME",
    receiptLineId: null,
    countedQty: 5,
    postEventStock: 5,
    recordedAt: "2026-10-20T00:00:00.000Z",
    createdAt: "2026-10-29T10:00:00.000Z",
  },
];
const requestedBusinesses: string[] = [];

mock.module(
  pathToFileURL(
    resolve("src/features/inventory-intelligence/repository/purchase-history-repository.ts"),
  ).href,
  {
    namedExports: {
      async listItemPurchaseHistories(businessId: string) {
        requestedBusinesses.push(businessId);
        return histories;
      },
      async findItemPurchaseHistory(businessId: string, itemId: string) {
        requestedBusinesses.push(businessId);
        return histories.find((h) => h.itemId === itemId) ?? null;
      },
      async archiveItem(businessId: string, itemId: string) {
        requestedBusinesses.push(businessId);
        return histories.some((h) => h.itemId === itemId);
      },
    },
  },
);
mock.module(
  pathToFileURL(
    resolve("src/features/inventory-intelligence/repository/stock-snapshot-repository.ts"),
  ).href,
  {
    namedExports: {
      async listStockSnapshotsForBusiness() {
        return snapshots;
      },
      async listStockSnapshotsForItem(_b: string, itemId: string) {
        return snapshots.filter((s) => s.itemId === itemId);
      },
    },
  },
);
const service = import("./movement-service");
// 12:00 WIB on 30 Oct.
const now = new Date("2026-10-30T05:00:00Z");

test("items are listed by FSN urgency first, then by name", async () => {
  const { getItemMovements } = await service;
  const movements = await getItemMovements("business", now);
  assert.deepEqual(
    movements.map((m) => [m.name, m.fsn.status]),
    [
      ["Garam", "DEAD_STOCK"],
      ["Tepung", "SLOW_MOVING"],
      ["Gula", "NORMAL"],
      ["Kopi", "NEW_ITEM"],
    ],
  );
  assert.deepEqual(requestedBusinesses.at(-1), "business");
});

test("the warning list contains DEAD_STOCK and SLOW_MOVING items", async () => {
  const { getSlowingItems } = await service;
  const slowing = await getSlowingItems("business", now);
  assert.deepEqual(
    slowing.map((m) => m.name),
    ["Garam", "Tepung"],
  );
});

test("item detail shows purchases newest first, cooldown status, and null for missing items", async () => {
  const { getItemMovementDetail } = await service;
  const detail = await getItemMovementDetail("business", "tepung", now);
  assert.equal(detail?.purchases[0].date, "2026-10-25");
  assert.equal(detail?.nextOpnameAllowedAt, null);

  const garamDetail = await getItemMovementDetail("business", "garam", now);
  assert.equal(garamDetail?.nextOpnameAllowedAt, "2026-10-30T10:00:00.000Z");

  assert.equal(await getItemMovementDetail("business", "missing", now), null);
});
