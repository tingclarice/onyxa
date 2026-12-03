import assert from "node:assert/strict";
import { describe, test } from "node:test";
import type { RestockEvent, StockSnapshotRecord } from "../types/inventory";
import {
  buildSegmentChain,
  buildSpeedflowSeries,
  calculateLiveSpeedflow,
  calculateOpnameAudit,
  calculateOpnameAuditHistory,
  classifyStoreFsn,
  getNextOpnameAllowedAt,
} from "./speedflow-rules";

function restock(
  id: string,
  date: string,
  quantity: number,
  lineTotal = quantity * 10_000,
  createdAt = `${date}T01:00:00.000Z`,
): RestockEvent {
  return {
    receiptLineId: id,
    date,
    recordedAt: `${date}T00:00:00.000Z`,
    quantity,
    lineTotal,
    createdAt,
  };
}

function snapshot(
  id: string,
  date: string,
  countedQty: number,
  postEventStock = countedQty,
  opts: {
    source?: "INLINE_RESTOCK" | "STANDALONE_OPNAME";
    receiptLineId?: string | null;
    createdAt?: string;
  } = {},
): StockSnapshotRecord {
  return {
    id,
    itemId: "item-1",
    source: opts.source ?? "STANDALONE_OPNAME",
    receiptLineId: opts.receiptLineId ?? null,
    countedQty,
    postEventStock,
    recordedAt: `${date}T00:00:00.000Z`,
    createdAt: opts.createdAt ?? `${date}T01:00:00.000Z`,
  };
}

describe("Mode 1: Unified 30-Day Segment-Chain Speedflow", () => {
  test("Example 1: Same-day stock correction (10 + 12, then UPDATE_STOCK(14) on Day 2 = 8/day)", () => {
    const restocks = [
      restock("l-1", "2026-11-01", 10),
      restock("l-2", "2026-11-02", 12),
    ];
    const snapshots = [snapshot("s-1", "2026-11-02", 14, 14)];

    const result = calculateLiveSpeedflow(
      restocks,
      snapshots,
      new Date("2026-11-02T12:00:00.000Z"),
    );

    assert.equal(result.confidence, "CALIBRATED");
    assert.equal(result.speedflowPerDay, 8);
    assert.equal(result.todaysAmount, 14);
    assert.equal(result.completedSegments, 2);
    assert.equal(result.hasCountDiscrepancy, false);
  });

  test("Example 2: Later-day stock update > lastRestock (Day 1: 10, Day 2: 12, Day 3: UPDATE(14) = 4/day)", () => {
    const restocks = [
      restock("l-1", "2026-11-01", 10),
      restock("l-2", "2026-11-02", 12),
    ];
    const snapshots = [snapshot("s-1", "2026-11-03", 14, 14)];

    const result = calculateLiveSpeedflow(
      restocks,
      snapshots,
      new Date("2026-11-03T12:00:00.000Z"),
    );

    assert.equal(result.confidence, "CALIBRATED");
    assert.equal(result.speedflowPerDay, 4); // (8 + 0) / (1 + 1)
    assert.equal(result.todaysAmount, 14);
    assert.equal(result.hasCountDiscrepancy, false);
  });

  test("Example 3: Later-day stock update <= lastRestock (Day 1: 10, Day 2: 12, Day 3: UPDATE(5) = 8.5/day)", () => {
    const restocks = [
      restock("l-1", "2026-11-01", 10),
      restock("l-2", "2026-11-02", 12),
    ];
    const snapshots = [snapshot("s-1", "2026-11-03", 5, 5)];

    const result = calculateLiveSpeedflow(
      restocks,
      snapshots,
      new Date("2026-11-03T12:00:00.000Z"),
    );

    assert.equal(result.confidence, "CALIBRATED");
    assert.equal(result.speedflowPerDay, 8.5); // (10 + 7) / (1 + 1)
    assert.equal(result.todaysAmount, 5);
    assert.equal(result.hasCountDiscrepancy, false);
  });

  test("Inline restock: null creates no update; explicit 0 and non-zero carry leftover cleanly", () => {
    // Day 1: RESTOCK(10) with current_stock_before = 5 -> todaysAmount = 15
    // Day 6: RESTOCK(20) with current_stock_before = 5 -> Seg 1 adjusted to 15 - 5 = 10 over 5 days = 2/day
    const restocks = [
      restock("l-1", "2026-11-01", 10),
      restock("l-2", "2026-11-06", 20),
    ];
    const snapshots = [
      snapshot("s-1", "2026-11-01", 5, 15, { source: "INLINE_RESTOCK", receiptLineId: "l-1" }),
      snapshot("s-2", "2026-11-06", 5, 25, { source: "INLINE_RESTOCK", receiptLineId: "l-2" }),
    ];

    const result = calculateLiveSpeedflow(
      restocks,
      snapshots,
      new Date("2026-11-06T12:00:00.000Z"),
    );

    assert.equal(result.confidence, "CALIBRATED");
    assert.equal(result.speedflowPerDay, 2);
    assert.equal(result.todaysAmount, 25);

    // Explicit 0 shelf count
    const zeroResult = calculateLiveSpeedflow(
      [restock("l-1", "2026-11-01", 30)],
      [
        snapshot("s-1", "2026-11-01", 0, 30, { source: "INLINE_RESTOCK", receiptLineId: "l-1" }),
        snapshot("s-2", "2026-11-11", 0, 0),
      ],
      new Date("2026-11-11T12:00:00.000Z"),
    );
    assert.equal(zeroResult.confidence, "CALIBRATED");
    assert.equal(zeroResult.speedflowPerDay, 3);
    assert.equal(zeroResult.todaysAmount, 0);
  });

  test("Merges same-day RESTOCK lines without inventing 0-day sales", () => {
    const restocks = [
      restock("l-1", "2026-11-01", 10),
      restock("l-2a", "2026-11-02", 10),
      restock("l-2b", "2026-11-02", 5),
    ];
    const result = calculateLiveSpeedflow(
      restocks,
      [],
      new Date("2026-11-02T12:00:00.000Z"),
    );

    assert.equal(result.confidence, "ESTIMATED");
    assert.equal(result.completedSegments, 1);
    assert.equal(result.speedflowPerDay, 10);
    assert.equal(result.todaysAmount, 15);
  });

  test("Option B silence cap slows silent positive stock without zeroing OUT_OF_STOCK", () => {
    // Day 1: RESTOCK(10), Day 2: RESTOCK(10) -> rawSpeed = 10/day, todaysAmount = 10.
    // On Day 22 (20 days of silence): capped at 10 / 20 = 0.5/day.
    const restocks = [
      restock("l-1", "2026-11-01", 10),
      restock("l-2", "2026-11-02", 10),
    ];
    const silent = calculateLiveSpeedflow(
      restocks,
      [],
      new Date("2026-11-22T12:00:00.000Z"),
    );
    assert.equal(silent.speedflowPerDay, 0.5);

    // If todaysAmount is 0 (UPDATE_STOCK(0) on Day 5 after RESTOCK(10) on Day 1),
    // speedflow stays 10 / 4 = 2.5/day even days later (no zeroing out!).
    const outOfStock = calculateLiveSpeedflow(
      [restock("l-1", "2026-11-01", 10)],
      [snapshot("s-1", "2026-11-05", 0, 0)],
      new Date("2026-11-15T12:00:00.000Z"),
    );
    assert.equal(outOfStock.speedflowPerDay, 2.5);
    assert.equal(outOfStock.todaysAmount, 0);
  });

  test("WIB timezone: 01:00 WIB (18:00Z prior UTC day) includes today's WIB restock", () => {
    // 2026-11-10 01:00 WIB === 2026-11-09T18:00:00.000Z
    const restocks = [
      restock("l-1", "2026-11-05", 10),
      restock("l-2", "2026-11-10", 10),
    ];
    const result = calculateLiveSpeedflow(
      restocks,
      [],
      new Date("2026-11-09T18:00:00.000Z"),
    );
    assert.equal(result.completedSegments, 1);
    assert.equal(result.speedflowPerDay, 2); // 10 / 5 days
  });

  test("Orders backdated entries strictly by recordedAt ASC rather than createdAt", () => {
    const restocks = [
      restock("l-1", "2026-11-01", 10, 100_000, "2026-11-20T01:00:00.000Z"),
      restock("l-2", "2026-11-05", 12, 120_000, "2026-11-05T01:00:00.000Z"),
    ];
    const snapshots = [
      snapshot("s-1", "2026-11-06", 4, 4, { createdAt: "2026-11-06T01:00:00.000Z" }),
    ];

    const chain = buildSegmentChain(restocks, snapshots, "2026-11-06");
    assert.deepEqual(
      chain.segments.map((s) => [s.startDate, s.endDate, s.unitsSold]),
      [
        ["2026-11-01", "2026-11-05", 10],
        ["2026-11-05", "2026-11-06", 8],
      ],
    );
  });

  test("Flags COUNT_DISCREPANCY when leftover exceeds previous segment sales", () => {
    const restocks = [
      restock("l-1", "2026-11-01", 10),
      restock("l-2", "2026-11-02", 10),
    ];
    const snapshots = [snapshot("s-1", "2026-11-03", 25, 25)];

    const result = calculateLiveSpeedflow(
      restocks,
      snapshots,
      new Date("2026-11-03T12:00:00.000Z"),
    );

    assert.equal(result.hasCountDiscrepancy, true);
    assert.equal(result.speedflowPerDay, 0);
  });
});

describe("FSN Classification & 24h Cooldown", () => {
  test("Classifies NEW_ITEM, OUT_OF_STOCK, NEEDS_COUNT, DEAD_STOCK, SLOW_MOVING, FAST_MOVING, NORMAL", () => {
    const now = new Date("2026-11-20T05:00:00.000Z"); // 2026-11-20 WIB

    const makeEntry = (
      itemId: string,
      restocks: RestockEvent[],
      snapshots: StockSnapshotRecord[],
    ) => ({
      itemId,
      restocks,
      snapshots,
      speedflow: calculateLiveSpeedflow(restocks, snapshots, now),
    });

    const entries = [
      // NEW_ITEM (< 7 days old)
      makeEntry("new", [restock("n1", "2026-11-16", 10)], []),
      // OUT_OF_STOCK (latest event is UPDATE_STOCK(0))
      makeEntry(
        "oos",
        [restock("o1", "2026-11-01", 20)],
        [snapshot("os1", "2026-11-10", 0, 0)],
      ),
      // NEEDS_COUNT (speedflow = 0, no recent opname)
      makeEntry("needs", [restock("nc1", "2026-10-10", 5)], []),
      // DEAD_STOCK (speedflow = 0 across an observed multi-day interval, recent opname with stock > 0)
      makeEntry("dead", [restock("d0", "2026-11-01", 12)], [snapshot("d1", "2026-11-15", 12, 12)]),
      // Active #1: SLOW_MOVING via DOH > 14 (20 + 10 = 30 sold / 10d = 3/day; 90 left on Nov 11 -> on Nov 20 est=63, DOH=21)
      makeEntry(
        "slow-doh",
        [restock("sd1", "2026-11-01", 20), restock("sd2", "2026-11-10", 100)],
        [snapshot("sd-s", "2026-11-11", 90, 90)],
      ),
      // Active #2: SLOW_MOVING via P20 and < 1.0/day (0.2/day)
      makeEntry(
        "slow-p20",
        [restock("sp1", "2026-11-01", 2), restock("sp2", "2026-11-11", 2)],
        [snapshot("sp-s", "2026-11-19", 0.2, 0.2)],
      ),
      // Active #3: NORMAL (3/day)
      makeEntry(
        "norm-1",
        [restock("m1", "2026-11-10", 15), restock("m2", "2026-11-15", 15)],
        [],
      ),
      // Active #4: NORMAL (4/day)
      makeEntry(
        "norm-2",
        [restock("m3", "2026-11-10", 20), restock("m4", "2026-11-15", 20)],
        [],
      ),
      // Active #5: FAST_MOVING via P80 (10/day, >= 7d old)
      makeEntry(
        "fast",
        [restock("f1", "2026-11-10", 50), restock("f2", "2026-11-15", 50)],
        [],
      ),
    ];

    const fsn = classifyStoreFsn(entries, now);
    assert.equal(fsn.get("new")?.status, "NEW_ITEM");
    assert.equal(fsn.get("oos")?.status, "OUT_OF_STOCK");
    assert.equal(fsn.get("needs")?.status, "NEEDS_COUNT");
    assert.equal(fsn.get("dead")?.status, "DEAD_STOCK");
    assert.equal(fsn.get("slow-doh")?.status, "SLOW_MOVING");
    assert.equal(fsn.get("slow-p20")?.status, "SLOW_MOVING");
    assert.equal(fsn.get("norm-1")?.status, "NORMAL");
    assert.equal(fsn.get("norm-2")?.status, "NORMAL");
    assert.equal(fsn.get("fast")?.status, "FAST_MOVING");
  });

  test("Same-day double restocks without a multi-day interval classify as NEEDS_COUNT, never DEAD_STOCK", () => {
    const now = new Date("2026-11-20T05:00:00.000Z");
    const makeEntry = (
      itemId: string,
      restocks: RestockEvent[],
      snapshots: StockSnapshotRecord[],
    ) => ({
      itemId,
      restocks,
      snapshots,
      speedflow: calculateLiveSpeedflow(restocks, snapshots, now),
    });

    const entries = [
      // 1. Two restocks on the same day, no snapshots -> NEEDS_COUNT
      makeEntry(
        "same-day-no-snap",
        [restock("a1", "2026-11-01", 1), restock("a2", "2026-11-01", 1)],
        [],
      ),
      // 2. Two restocks on the same day + INLINE_RESTOCK on the same day -> NEEDS_COUNT
      makeEntry(
        "same-day-inline",
        [restock("b1", "2026-11-01", 5), restock("b2", "2026-11-01", 5)],
        [
          snapshot("sb-1", "2026-11-01", 0, 10, {
            source: "INLINE_RESTOCK",
            receiptLineId: "b1",
          }),
        ],
      ),
      // 3. Two restocks on the same day + STANDALONE_OPNAME on the same day -> NEEDS_COUNT
      makeEntry(
        "same-day-opname",
        [restock("c1", "2026-11-01", 10), restock("c2", "2026-11-01", 10)],
        [snapshot("sc-1", "2026-11-01", 20, 20)],
      ),
      // 4. Two restocks on the same day + STANDALONE_OPNAME 14 days later with 0 sold -> DEAD_STOCK
      makeEntry(
        "same-day-later-opname",
        [restock("d1", "2026-11-01", 1), restock("d2", "2026-11-01", 1)],
        [snapshot("sd-1", "2026-11-15", 2, 2)],
      ),
    ];

    const fsn = classifyStoreFsn(entries, now);
    assert.equal(fsn.get("same-day-no-snap")?.status, "NEEDS_COUNT");
    assert.equal(fsn.get("same-day-inline")?.status, "NEEDS_COUNT");
    assert.equal(fsn.get("same-day-opname")?.status, "NEEDS_COUNT");
    assert.equal(fsn.get("same-day-later-opname")?.status, "DEAD_STOCK");
  });

  test("Respects custom slowMovingDohDays threshold per business", () => {
    const now = new Date("2026-11-20T05:00:00.000Z"); // 2026-11-20 WIB
    // doh-10: Nov 1 (20) -> Nov 11 (38): 20 sold / 10 days = 2/day; 9 days later on Nov 20 est=20 -> daysOnHand = 10.
    // doh-21: Nov 1 (20) -> Nov 10 (100), Nov 11 snapshot 90: 3/day; 9 days later on Nov 20 est=63 -> daysOnHand = 21.
    const restock10 = [restock("r-1", "2026-11-01", 20), restock("r-2", "2026-11-11", 38)];
    const restock21 = [restock("q-1", "2026-11-01", 20), restock("q-2", "2026-11-10", 100)];
    const snap21 = [snapshot("sq", "2026-11-11", 90, 90)];

    const entries = [
      {
        itemId: "doh-10",
        restocks: restock10,
        snapshots: [],
        speedflow: calculateLiveSpeedflow(restock10, [], now),
      },
      {
        itemId: "doh-21",
        restocks: restock21,
        snapshots: snap21,
        speedflow: calculateLiveSpeedflow(restock21, snap21, now),
      },
    ];

    // Default (14d): doh-10 is NORMAL, doh-21 is SLOW_MOVING.
    const defaultFsn = classifyStoreFsn(entries, now);
    assert.equal(defaultFsn.get("doh-10")?.status, "NORMAL");
    assert.equal(defaultFsn.get("doh-21")?.status, "SLOW_MOVING");

    // Strict shop (7d): both doh-10 and doh-21 are SLOW_MOVING.
    const strictFsn = classifyStoreFsn(entries, now, { slowMovingDohDays: 7 });
    assert.equal(strictFsn.get("doh-10")?.status, "SLOW_MOVING");
    assert.equal(strictFsn.get("doh-21")?.status, "SLOW_MOVING");

    // Relaxed shop (30d): both doh-10 and doh-21 are NORMAL.
    const relaxedFsn = classifyStoreFsn(entries, now, { slowMovingDohDays: 30 });
    assert.equal(relaxedFsn.get("doh-10")?.status, "NORMAL");
    assert.equal(relaxedFsn.get("doh-21")?.status, "NORMAL");
  });

  test("24-hour standalone opname cooldown returns expiry timestamp within 24h and null after", () => {
    const snap = snapshot("s-1", "2026-11-10", 5, 5, {
      createdAt: "2026-11-10T08:00:00.000Z",
    });

    assert.equal(
      getNextOpnameAllowedAt([snap], new Date("2026-11-11T07:59:59.000Z")),
      "2026-11-11T08:00:00.000Z",
    );
    assert.equal(
      getNextOpnameAllowedAt([snap], new Date("2026-11-11T08:00:00.000Z")),
      null,
    );
  });
});

describe("Mode 2: Retroactive Opname Audit", () => {
  test("Reconciles long anchor-to-anchor gap (45 days) with weighted average COGS", () => {
    const sOld = snapshot("s-1", "2026-09-01", 10, 10);
    const sNew = snapshot("s-2", "2026-10-16", 5, 25, {
      source: "INLINE_RESTOCK",
      receiptLineId: "l-end",
    });
    const restocks = [
      restock("l-1", "2026-09-15", 20, 200_000),
      restock("l-2", "2026-10-01", 20, 240_000),
      restock("l-end", "2026-10-16", 20, 300_000),
    ];

    const audit = calculateOpnameAudit(sOld, sNew, restocks);

    assert.equal(audit.days, 45);
    assert.equal(audit.restockedQty, 40);
    assert.equal(audit.actualUnitsOut, 45);
    assert.equal(audit.auditSpeedflow, 1);
    assert.equal(audit.weightedAverageUnitCost, 11_000);
    assert.equal(audit.actualCOGS, 495_000);
    assert.equal(audit.hasCountDiscrepancy, false);
  });

  test("Carries postEventStock from inline restock into the next audit interval", () => {
    const s1 = snapshot("s-1", "2026-11-01", 5, 15, {
      source: "INLINE_RESTOCK",
      receiptLineId: "l-1",
    });
    const s2 = snapshot("s-2", "2026-11-06", 5, 25, {
      source: "INLINE_RESTOCK",
      receiptLineId: "l-2",
    });
    const s3 = snapshot("s-3", "2026-11-11", 5, 5);
    const restocks = [
      restock("l-1", "2026-11-01", 10, 100_000),
      restock("l-2", "2026-11-06", 20, 200_000),
    ];

    const history = calculateOpnameAuditHistory([s3, s1, s2], restocks);
    assert.equal(history.length, 2);
    assert.equal(history[0].actualUnitsOut, 20);
    assert.equal(history[0].auditSpeedflow, 4);
    assert.equal(history[1].actualUnitsOut, 10);
    assert.equal(history[1].auditSpeedflow, 2);
  });
});

describe("Moving Speed Chart Series (daily / weekly / monthly)", () => {
  const sampleSegments = [
    { startDate: "2026-11-02", endDate: "2026-11-02", days: 0, unitsSold: 0, hasCountDiscrepancy: false },
    { startDate: "2026-11-02", endDate: "2026-11-09", days: 7, unitsSold: 70, hasCountDiscrepancy: false }, // 10/day (high)
    { startDate: "2026-11-09", endDate: "2026-11-16", days: 7, unitsSold: 35, hasCountDiscrepancy: false }, // 5/day (normal)
    { startDate: "2026-11-16", endDate: "2026-11-23", days: 7, unitsSold: 7, hasCountDiscrepancy: false },  // 1/day (slow)
  ];

  test("daily series excludes 0-day segments and classifies high, normal, and slow periods", () => {
    const series = buildSpeedflowSeries(sampleSegments, "daily");
    assert.equal(series.points.length, 3);
    assert.ok(Math.abs(series.averageRate - 112 / 21) < 1e-9);
    assert.deepEqual(
      series.points.map((p) => [p.rate, p.level]),
      [
        [10, "high"],
        [5, "normal"],
        [1, "slow"],
      ],
    );
  });

  test("weekly series scales bucket rates to units per week", () => {
    const series = buildSpeedflowSeries(sampleSegments, "weekly");
    assert.equal(series.points.length, 3);
    assert.deepEqual(
      series.points.map((p) => [p.key, Math.round(p.rate)]),
      [
        ["2026-11-02", 70],
        ["2026-11-09", 35],
        ["2026-11-16", 7],
      ],
    );
  });

  test("monthly series splits cross-month segments and scales partial months to 30 days", () => {
    const crossMonth = [
      { startDate: "2026-11-28", endDate: "2026-12-03", days: 5, unitsSold: 25, hasCountDiscrepancy: false }, // 5/day
    ];
    const series = buildSpeedflowSeries(crossMonth, "monthly");
    assert.equal(series.points.length, 2);
    assert.equal(series.points[0].key, "2026-11");
    assert.equal(series.points[0].activeDays, 3); // Nov 28, 29, 30
    assert.equal(series.points[0].rate, 150); // 5/day * 30
    assert.equal(series.points[1].key, "2026-12");
    assert.equal(series.points[1].activeDays, 2); // Dec 1, 2
    assert.equal(series.points[1].rate, 150); // 5/day * 30
  });
});
