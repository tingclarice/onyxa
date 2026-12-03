import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  StockOpnameError,
  type ItemPurchaseHistory,
  type StockSnapshotRecord,
} from "../types/inventory";

let existingItems = new Set<string>();
let snapshots: StockSnapshotRecord[] = [];
let purchaseHistory: ItemPurchaseHistory | null = null;
let mockCreatedAt = "2026-11-01T10:00:00.000Z";

mock.module(
  pathToFileURL(
    resolve("src/features/inventory-intelligence/repository/stock-snapshot-repository.ts"),
  ).href,
  {
    namedExports: {
      async activeItemExists(_businessId: string, itemId: string) {
        return existingItems.has(itemId);
      },
      async createStandaloneStockSnapshot(input: {
        itemId: string;
        countedQty: number;
        recordedAt: Date;
      }) {
        const record: StockSnapshotRecord = {
          id: `snap-${snapshots.length + 1}`,
          itemId: input.itemId,
          source: "STANDALONE_OPNAME",
          receiptLineId: null,
          countedQty: input.countedQty,
          postEventStock: input.countedQty,
          recordedAt: input.recordedAt.toISOString(),
          createdAt: mockCreatedAt,
        };
        snapshots.push(record);
        return record;
      },
      async listStockSnapshotsForItem() {
        return [...snapshots];
      },
    },
  },
);

mock.module(
  pathToFileURL(
    resolve("src/features/inventory-intelligence/repository/purchase-history-repository.ts"),
  ).href,
  {
    namedExports: {
      async findItemPurchaseHistory() {
        return purchaseHistory;
      },
    },
  },
);

const service = import("./stock-opname-service");
const actor = { businessId: "biz-1", memberId: "mem-1" };
const ITEM_ID = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
  existingItems = new Set([ITEM_ID]);
  snapshots = [];
  mockCreatedAt = "2026-11-01T10:00:00.000Z";
  purchaseHistory = {
    itemId: ITEM_ID,
    name: "Gula Pasir",
    baseUnit: "KG",
    purchases: [{ date: "2026-11-05", quantity: 10 }],
    restocks: [
      {
        receiptLineId: "line-1",
        date: "2026-11-05",
        recordedAt: "2026-11-05T00:00:00.000Z",
        quantity: 10,
        lineTotal: 150_000,
        createdAt: "2026-11-05T01:00:00.000Z",
      },
    ],
    lastPurchase: null,
  };
});

test("rejects opname for an item not in the active business", async () => {
  const { recordStandaloneStockOpname } = await service;
  await assert.rejects(
    () =>
      recordStandaloneStockOpname(actor, {
        itemId: "22222222-2222-4222-8222-222222222222",
        countedQty: 5,
        recordedAt: "2026-11-10",
      }),
    StockOpnameError,
  );
});

test("first opname creates anchor with null audit; second opname with 0 after 24h triggers reconciliation", async () => {
  const { recordStandaloneStockOpname } = await service;

  const first = await recordStandaloneStockOpname(
    actor,
    { itemId: ITEM_ID, countedQty: 10, recordedAt: "2026-11-01" },
    new Date("2026-11-01T10:00:00.000Z"),
  );
  assert.equal(first.snapshot.countedQty, 10);
  assert.equal(first.snapshot.postEventStock, 10);
  assert.equal(first.audit, null);

  mockCreatedAt = "2026-11-11T10:00:00.000Z";
  const second = await recordStandaloneStockOpname(
    actor,
    { itemId: ITEM_ID, countedQty: 0, recordedAt: "2026-11-11" },
    new Date("2026-11-11T10:00:00.000Z"),
  );
  assert.equal(second.snapshot.countedQty, 0);
  assert.equal(second.snapshot.postEventStock, 0);
  assert.ok(second.audit);
  assert.equal(second.audit.actualUnitsOut, 20);
  assert.equal(second.audit.auditSpeedflow, 2);
  assert.equal(second.audit.actualCOGS, 300_000);
});

test("enforces 24-hour cooldown and rejects duplicate standalone opname date", async () => {
  const { recordStandaloneStockOpname } = await service;

  await recordStandaloneStockOpname(
    actor,
    { itemId: ITEM_ID, countedQty: 10, recordedAt: "2026-11-01" },
    new Date("2026-11-01T10:00:00.000Z"),
  );

  // Within 24h -> blocked by cooldown
  await assert.rejects(
    () =>
      recordStandaloneStockOpname(
        actor,
        { itemId: ITEM_ID, countedQty: 8, recordedAt: "2026-11-02" },
        new Date("2026-11-02T09:59:59.000Z"),
      ),
    /24 jam/,
  );

  // After 24h, but same recordedAt date -> rejected as duplicate date
  await assert.rejects(
    () =>
      recordStandaloneStockOpname(
        actor,
        { itemId: ITEM_ID, countedQty: 8, recordedAt: "2026-11-01" },
        new Date("2026-11-03T10:00:00.000Z"),
      ),
    /tanggal ini sudah tercatat/,
  );
});
