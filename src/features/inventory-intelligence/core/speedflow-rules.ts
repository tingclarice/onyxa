import type {
  FsnClassification,
  FsnStatus,
  ItemMovement,
  OpnameAuditResult,
  RestockEvent,
  SpeedflowChartPeriod,
  SpeedflowChartPoint,
  SpeedflowChartSeries,
  SpeedflowPointLevel,
  SpeedflowResult,
  SpeedflowSegment,
  StockSnapshotRecord,
} from "../types/inventory";
import { addDays, daysBetween, toLocalDateKey } from "./burn-rate-rules";

// Unified Segment-Chain Speedflow & FSN Engine (pure calculations, no DB/React/Next):
//
// Mode 1 (Live Dashboard Speedflow):
//   - Events are RESTOCK (saved receipt lines merged per WIB/receipt calendar day) and
//     UPDATE_STOCK (inline restock stock checks or standalone Stock Opname snapshots).
//   - Events are replayed chronologically (recordedAt ASC; same day: RESTOCK before UPDATE_STOCK).
//   - Live velocity sums unitsSold and days for completed segments ending within the last 30 days,
//     capped when todaysAmount > 0 by todaysAmount / daysSinceLastEvent to avoid Day-30 cliffs.
//
// FSN Classification:
//   - Pre-guardrails: NEW_ITEM (< 7d), OUT_OF_STOCK (latest UPDATE_STOCK(0)), NEEDS_COUNT.
//   - DEAD_STOCK, SLOW_MOVING (DOH > 14d or <= P20 & < 1.0/day), FAST_MOVING (>= P80), NORMAL.
//
// Mode 2 (Retroactive Opname Audit):
//   - Consecutive anchor pair (S_old, S_new) reconciliation: actualUnitsOut, auditSpeedflow,
//     weightedAverageUnitCost, and actualCOGS.

export const MAX_WINDOW_DAYS = 30;
export const NEW_ITEM_MIN_DAYS = 7;
export const RECENT_OPNAME_DAYS = 45;
export const SLOW_MOVING_DOH_DAYS = 14;
export const SLOW_MOVING_MAX_VELOCITY = 1.0;
export const SLOW_MOVING_PERCENTILE = 0.2;
export const FAST_MOVING_PERCENTILE = 0.8;
export const MIN_ITEMS_FOR_PERCENTILE = 5;
export const OPNAME_COOLDOWN_MS = 24 * 60 * 60 * 1000;
export const HIGH_SPEED_RATIO = 1.2;
export const SLOW_SPEED_RATIO = 0.7;

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface SegmentChainEvent {
  kind: "RESTOCK" | "UPDATE_STOCK";
  date: string;
  qty: number;
  createdAt: string;
}

export interface SegmentChainResult {
  events: SegmentChainEvent[];
  segments: SpeedflowSegment[];
  todaysAmount: number | null;
  firstEventDate: string | null;
  lastEventDate: string | null;
  latestEventKind: "RESTOCK" | "UPDATE_STOCK" | null;
}

/** Chronological comparator: strictly by recordedAt ASC, tie-broken by createdAt ASC. */
export function compareChronologically(
  a: { recordedAt: string; createdAt: string },
  b: { recordedAt: string; createdAt: string },
): number {
  const diff = Date.parse(a.recordedAt) - Date.parse(b.recordedAt);
  if (diff !== 0) return diff;
  return Date.parse(a.createdAt) - Date.parse(b.createdAt);
}

/** Sort snapshots strictly by recordedAt ASC (handles backdated entries). */
export function sortSnapshotsChronologically(
  snapshots: StockSnapshotRecord[],
): StockSnapshotRecord[] {
  return [...snapshots].sort(compareChronologically);
}

/** Sort restocks strictly by recordedAt ASC (handles backdated entries). */
export function sortRestocksChronologically(
  restocks: RestockEvent[],
): RestockEvent[] {
  return [...restocks].sort(compareChronologically);
}

/**
 * Replays an item's RESTOCK and UPDATE_STOCK events in strict chronological order
 * (recordedAt ASC, with same-day RESTOCK ordered before UPDATE_STOCK).
 */
export function buildSegmentChain(
  restocks: RestockEvent[],
  snapshots: StockSnapshotRecord[],
  today: string,
): SegmentChainResult {
  const totalQtyByDate = new Map<string, number>();
  const earliestCreatedByDate = new Map<string, string>();

  for (const restock of restocks) {
    const date = restock.recordedAt.slice(0, 10);
    if (date > today || restock.quantity <= 0) continue;
    totalQtyByDate.set(date, (totalQtyByDate.get(date) ?? 0) + restock.quantity);
    const existingCreated = earliestCreatedByDate.get(date);
    if (!existingCreated || restock.createdAt < existingCreated) {
      earliestCreatedByDate.set(date, restock.createdAt);
    }
  }

  const events: SegmentChainEvent[] = [];
  for (const [date, qty] of totalQtyByDate.entries()) {
    events.push({
      kind: "RESTOCK",
      date,
      qty,
      createdAt: earliestCreatedByDate.get(date) ?? `${date}T00:00:00.000Z`,
    });
  }

  for (const snapshot of snapshots) {
    const date = snapshot.recordedAt.slice(0, 10);
    if (date > today) continue;
    const sameDayRestockQty = totalQtyByDate.get(date);
    const qty =
      snapshot.source === "INLINE_RESTOCK" && sameDayRestockQty !== undefined
        ? snapshot.countedQty + sameDayRestockQty
        : snapshot.postEventStock;
    events.push({
      kind: "UPDATE_STOCK",
      date,
      qty,
      createdAt: snapshot.createdAt,
    });
  }

  events.sort((a, b) => {
    const dateCmp = a.date.localeCompare(b.date);
    if (dateCmp !== 0) return dateCmp;
    if (a.kind !== b.kind) return a.kind === "RESTOCK" ? -1 : 1;
    return a.createdAt.localeCompare(b.createdAt);
  });

  if (events.length === 0) {
    return {
      events,
      segments: [],
      todaysAmount: null,
      firstEventDate: null,
      lastEventDate: null,
      latestEventKind: null,
    };
  }

  let startStock = events[0].qty;
  let prevDate = events[0].date;
  const segments: SpeedflowSegment[] = [];

  for (const event of events.slice(1)) {
    const days = daysBetween(prevDate, event.date);
    if (event.kind === "RESTOCK") {
      segments.push({
        startDate: prevDate,
        endDate: event.date,
        days,
        unitsSold: Math.max(0, startStock),
        hasCountDiscrepancy: false,
      });
      startStock = event.qty;
      prevDate = event.date;
      continue;
    }

    if (event.qty > startStock) {
      const leftover = event.qty - startStock;
      let discrepancy = false;
      if (segments.length > 0) {
        const prev = segments[segments.length - 1];
        if (leftover > prev.unitsSold) {
          discrepancy = true;
          prev.hasCountDiscrepancy = true;
        }
        prev.unitsSold = Math.max(0, prev.unitsSold - leftover);
      }
      segments.push({
        startDate: prevDate,
        endDate: event.date,
        days,
        unitsSold: 0,
        hasCountDiscrepancy: discrepancy,
      });
      startStock = event.qty;
      prevDate = event.date;
    } else {
      segments.push({
        startDate: prevDate,
        endDate: event.date,
        days,
        unitsSold: Math.max(0, startStock - event.qty),
        hasCountDiscrepancy: false,
      });
      startStock = event.qty;
      prevDate = event.date;
    }
  }

  return {
    events,
    segments,
    todaysAmount: startStock,
    firstEventDate: events[0].date,
    lastEventDate: prevDate,
    latestEventKind: events[events.length - 1].kind,
  };
}

/** Mode 1: Live Dashboard Speedflow (Unified 30-day Segment-Chain with silence cap). */
export function calculateLiveSpeedflow(
  restocks: RestockEvent[],
  snapshots: StockSnapshotRecord[],
  now: Date,
): SpeedflowResult {
  const today = toLocalDateKey(now);
  const cutoff30 = addDays(today, -MAX_WINDOW_DAYS);
  const chain = buildSegmentChain(restocks, snapshots, today);
  const windowSegments = chain.segments.filter((segment) => segment.endDate >= cutoff30);
  const hasUpdateStock30d = chain.events.some(
    (event) => event.kind === "UPDATE_STOCK" && event.date >= cutoff30,
  );
  const confidence = hasUpdateStock30d ? "CALIBRATED" : "ESTIMATED";
  const daysSinceLastEvent = chain.lastEventDate
    ? daysBetween(chain.lastEventDate, today)
    : null;

  let speedflowPerDay = 0;
  if (windowSegments.length > 0) {
    const totalSold = windowSegments.reduce((sum, segment) => sum + segment.unitsSold, 0);
    const totalDays = Math.max(
      1,
      windowSegments.reduce((sum, segment) => sum + segment.days, 0),
    );
    const rawSpeed = totalSold / totalDays;
    if (
      chain.todaysAmount !== null &&
      chain.todaysAmount > 0 &&
      daysSinceLastEvent !== null &&
      daysSinceLastEvent > 0
    ) {
      speedflowPerDay = Math.min(rawSpeed, chain.todaysAmount / daysSinceLastEvent);
    } else {
      speedflowPerDay = rawSpeed;
    }
  }

  let estCurrentStock: number | null = null;
  let daysOnHand: number | null = null;
  if (chain.todaysAmount !== null) {
    if (speedflowPerDay > 0) {
      estCurrentStock = Math.max(
        0,
        chain.todaysAmount - speedflowPerDay * (daysSinceLastEvent ?? 0),
      );
      daysOnHand = estCurrentStock / speedflowPerDay;
    } else {
      estCurrentStock = chain.todaysAmount;
    }
  }

  return {
    speedflowPerDay,
    confidence,
    windowDays: MAX_WINDOW_DAYS,
    todaysAmount: chain.todaysAmount,
    estCurrentStock,
    daysOnHand,
    daysSinceLastEvent,
    lastEventDate: chain.lastEventDate,
    firstEventDate: chain.firstEventDate,
    hasCountDiscrepancy: windowSegments.some((segment) => segment.hasCountDiscrepancy),
    completedSegments: windowSegments.length,
    segments: windowSegments,
  };
}

function percentile(sortedAsc: number[], p: number): number {
  const index = (sortedAsc.length - 1) * p;
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  if (lower === upper) return sortedAsc[lower];
  const weight = index - lower;
  return sortedAsc[lower] * (1 - weight) + sortedAsc[upper] * weight;
}

/** Store-wide FSN classification combining guardrails, DOH, and P20/P80 percentiles. */
export function classifyStoreFsn(
  entries: {
    itemId: string;
    speedflow: SpeedflowResult;
    snapshots: StockSnapshotRecord[];
    restocks: RestockEvent[];
  }[],
  now: Date,
  options: { slowMovingDohDays?: number } = {},
): Map<string, FsnClassification> {
  const slowMovingDohDays =
    options.slowMovingDohDays !== undefined &&
    Number.isFinite(options.slowMovingDohDays) &&
    options.slowMovingDohDays > 0
      ? options.slowMovingDohDays
      : SLOW_MOVING_DOH_DAYS;
  const today = toLocalDateKey(now);
  const cutoff45 = addDays(today, -RECENT_OPNAME_DAYS);
  const result = new Map<string, FsnClassification>();
  const activeEntries: { itemId: string; speedflow: SpeedflowResult }[] = [];

  for (const entry of entries) {
    const chain = buildSegmentChain(entry.restocks, entry.snapshots, today);
    const latestEventIsZeroUpdate =
      chain.latestEventKind === "UPDATE_STOCK" && chain.todaysAmount === 0;
    const hasRecentUpdateStock45d = entry.snapshots.some((snapshot) => {
      const date = snapshot.recordedAt.slice(0, 10);
      return date >= cutoff45 && date <= today;
    });

    if (
      entry.speedflow.firstEventDate !== null &&
      daysBetween(entry.speedflow.firstEventDate, today) < NEW_ITEM_MIN_DAYS
    ) {
      result.set(entry.itemId, { status: "NEW_ITEM", recommendedAction: null });
      continue;
    }

    if (latestEventIsZeroUpdate) {
      result.set(entry.itemId, {
        status: "OUT_OF_STOCK",
        recommendedAction: "Segera restock",
      });
      continue;
    }

    if (entry.speedflow.speedflowPerDay === 0) {
      const hasObservedMultiDaySegment = entry.speedflow.segments.some(
        (segment) => segment.days > 0,
      );
      if (
        hasObservedMultiDaySegment &&
        hasRecentUpdateStock45d &&
        (entry.speedflow.todaysAmount ?? 0) > 0
      ) {
        result.set(entry.itemId, {
          status: "DEAD_STOCK",
          recommendedAction: "Diskon / habiskan stok",
        });
      } else {
        result.set(entry.itemId, {
          status: "NEEDS_COUNT",
          recommendedAction: "Cek stok fisik di rak",
        });
      }
      continue;
    }

    activeEntries.push({ itemId: entry.itemId, speedflow: entry.speedflow });
  }

  const activeSpeeds = activeEntries
    .map((entry) => entry.speedflow.speedflowPerDay)
    .sort((a, b) => a - b);
  const hasEnoughForPercentile = activeSpeeds.length >= MIN_ITEMS_FOR_PERCENTILE;
  const p20 = hasEnoughForPercentile
    ? percentile(activeSpeeds, SLOW_MOVING_PERCENTILE)
    : null;
  const p80 = hasEnoughForPercentile
    ? percentile(activeSpeeds, FAST_MOVING_PERCENTILE)
    : null;

  for (const entry of activeEntries) {
    const { speedflowPerDay, daysOnHand } = entry.speedflow;
    const isSlowByDoh = daysOnHand !== null && daysOnHand > slowMovingDohDays;
    const isSlowByPercentile =
      p20 !== null && speedflowPerDay <= p20 && speedflowPerDay < SLOW_MOVING_MAX_VELOCITY;

    if (isSlowByDoh || isSlowByPercentile) {
      result.set(entry.itemId, {
        status: "SLOW_MOVING",
        recommendedAction: "Kurangi jumlah restock berikutnya",
      });
    } else if (p80 !== null && speedflowPerDay >= p80) {
      result.set(entry.itemId, {
        status: "FAST_MOVING",
        recommendedAction: "Jaga ketersediaan stok",
      });
    } else {
      result.set(entry.itemId, {
        status: "NORMAL",
        recommendedAction: null,
      });
    }
  }

  return result;
}

const FSN_URGENCY_RANK: Record<FsnStatus, number> = {
  DEAD_STOCK: 0,
  SLOW_MOVING: 1,
  NEEDS_COUNT: 2,
  OUT_OF_STOCK: 3,
  NORMAL: 4,
  FAST_MOVING: 5,
  NEW_ITEM: 6,
};

/** Sorts catalog items with dead/slow stock first, then by name. */
export function compareByFsnUrgency(a: ItemMovement, b: ItemMovement): number {
  const rankDiff = FSN_URGENCY_RANK[a.fsn.status] - FSN_URGENCY_RANK[b.fsn.status];
  if (rankDiff !== 0) return rankDiff;
  return a.name.localeCompare(b.name, "id");
}

/** Returns ISO-8601 timestamp when standalone opname cooldown expires, or null if ready. */
export function getNextOpnameAllowedAt(
  snapshots: StockSnapshotRecord[],
  now: Date,
): string | null {
  let latestCreatedMs = -Infinity;
  for (const snapshot of snapshots) {
    const ms = Date.parse(snapshot.createdAt);
    if (Number.isFinite(ms) && ms > latestCreatedMs) {
      latestCreatedMs = ms;
    }
  }
  if (!Number.isFinite(latestCreatedMs)) return null;
  const elapsed = now.getTime() - latestCreatedMs;
  if (elapsed < OPNAME_COOLDOWN_MS) {
    return new Date(latestCreatedMs + OPNAME_COOLDOWN_MS).toISOString();
  }
  return null;
}

/**
 * Restock events occurring strictly after `fromSnapshot` and up to `toSnapshot`,
 * excluding any restock line attached to `toSnapshot` (since `toSnapshot.countedQty`
 * was observed BEFORE `toSnapshot`'s restock was added) or `fromSnapshot`.
 */
export function selectIntervalRestocks(
  restocks: RestockEvent[],
  fromSnapshot: StockSnapshotRecord,
  toSnapshot: StockSnapshotRecord,
): RestockEvent[] {
  const fromMs = Date.parse(fromSnapshot.recordedAt);
  const toMs = Date.parse(toSnapshot.recordedAt);

  return restocks.filter((restock) => {
    if (
      toSnapshot.receiptLineId !== null &&
      restock.receiptLineId === toSnapshot.receiptLineId
    ) {
      return false;
    }
    if (
      fromSnapshot.receiptLineId !== null &&
      restock.receiptLineId === fromSnapshot.receiptLineId
    ) {
      return false;
    }
    const ts = Date.parse(restock.recordedAt);
    if (fromMs === toMs) {
      if (ts !== fromMs) return false;
      const createdMs = Date.parse(restock.createdAt);
      return (
        createdMs > Date.parse(fromSnapshot.createdAt) &&
        createdMs <= Date.parse(toSnapshot.createdAt)
      );
    }
    return ts > fromMs && ts <= toMs;
  });
}

/** Weighted average cost per base unit across the given restock events. */
export function calculateWeightedAverageUnitCost(
  restocks: RestockEvent[],
): number | null {
  let totalCost = 0;
  let totalQty = 0;
  for (const restock of restocks) {
    if (restock.quantity > 0 && restock.lineTotal >= 0) {
      totalCost += restock.lineTotal;
      totalQty += restock.quantity;
    }
  }
  if (totalQty <= 0) return null;
  return totalCost / totalQty;
}

/** Mode 2: Retroactive Opname Audit between two consecutive anchors (any span). */
export function calculateOpnameAudit(
  fromSnapshot: StockSnapshotRecord,
  toSnapshot: StockSnapshotRecord,
  restocks: RestockEvent[],
): OpnameAuditResult {
  const fromMs = Date.parse(fromSnapshot.recordedAt);
  const toMs = Date.parse(toSnapshot.recordedAt);
  const days = Math.max(1, (toMs - fromMs) / MS_PER_DAY);

  const intervalRestocks = selectIntervalRestocks(restocks, fromSnapshot, toSnapshot);
  const restockedQty = intervalRestocks.reduce((sum, r) => sum + r.quantity, 0);
  const rawUnitsOut = fromSnapshot.postEventStock + restockedQty - toSnapshot.countedQty;
  const hasCountDiscrepancy = rawUnitsOut < 0;
  const actualUnitsOut = Math.max(0, rawUnitsOut);
  const auditSpeedflow = actualUnitsOut / days;

  // Prefer weighted average unit cost from interval restocks; fall back to historical cost up to toSnapshot.
  const costPool =
    intervalRestocks.length > 0
      ? intervalRestocks
      : restocks.filter((r) => Date.parse(r.recordedAt) <= toMs);
  const weightedAverageUnitCost = calculateWeightedAverageUnitCost(costPool);
  const actualCOGS =
    weightedAverageUnitCost !== null ? actualUnitsOut * weightedAverageUnitCost : null;

  return {
    fromSnapshot,
    toSnapshot,
    days,
    restockedQty,
    actualUnitsOut,
    auditSpeedflow,
    weightedAverageUnitCost,
    actualCOGS,
    hasCountDiscrepancy,
  };
}

/** Computes all consecutive anchor-to-anchor audits for an item, newest first. */
export function calculateOpnameAuditHistory(
  snapshots: StockSnapshotRecord[],
  restocks: RestockEvent[],
): OpnameAuditResult[] {
  const sorted = sortSnapshotsChronologically(snapshots);
  const audits: OpnameAuditResult[] = [];
  for (let i = 1; i < sorted.length; i++) {
    audits.push(calculateOpnameAudit(sorted[i - 1], sorted[i], restocks));
  }
  return audits.reverse();
}

const CHART_MULTIPLIER: Record<SpeedflowChartPeriod, number> = {
  daily: 1,
  weekly: 7,
  monthly: 30,
};

function mondayOfWeek(dateKey: string): string {
  const d = new Date(`${dateKey}T00:00:00Z`);
  const offset = (d.getUTCDay() + 6) % 7;
  return addDays(dateKey, -offset);
}

/**
 * Aggregates completed segments (days > 0) into daily, weekly, or monthly
 * chart buckets, scaling rates to units/hari, units/minggu, or units/bulan
 * and tagging each bucket as "high", "normal", or "slow" vs. the item's average.
 */
export function buildSpeedflowSeries(
  segments: SpeedflowSegment[],
  period: SpeedflowChartPeriod,
): SpeedflowChartSeries {
  const activeSegments = segments.filter((segment) => segment.days > 0);
  if (activeSegments.length === 0) {
    return { points: [], averageRate: 0 };
  }

  const multiplier = CHART_MULTIPLIER[period];
  interface RawBucket {
    key: string;
    startDate: string;
    endDate: string;
    activeDays: number;
    unitsSold: number;
  }

  const rawBuckets: RawBucket[] = [];

  if (period === "daily") {
    for (const [index, segment] of activeSegments.entries()) {
      rawBuckets.push({
        key: `${segment.startDate}_${segment.endDate}_${index}`,
        startDate: segment.startDate,
        endDate: segment.endDate,
        activeDays: segment.days,
        unitsSold: segment.unitsSold,
      });
    }
  } else {
    const bucketMap = new Map<string, RawBucket>();
    for (const segment of activeSegments) {
      const dailyUnits = segment.unitsSold / segment.days;
      for (let offset = 0; offset < segment.days; offset++) {
        const day = addDays(segment.startDate, offset);
        const key = period === "weekly" ? mondayOfWeek(day) : day.slice(0, 7);
        const existing = bucketMap.get(key);
        if (existing) {
          existing.activeDays += 1;
          existing.unitsSold += dailyUnits;
          if (day > existing.endDate) existing.endDate = day;
        } else {
          bucketMap.set(key, {
            key,
            startDate: period === "weekly" ? key : `${key}-01`,
            endDate: period === "weekly" ? addDays(key, 6) : day,
            activeDays: 1,
            unitsSold: dailyUnits,
          });
        }
      }
    }
    rawBuckets.push(
      ...[...bucketMap.values()].sort((a, b) => a.key.localeCompare(b.key)),
    );
  }

  const totalUnits = rawBuckets.reduce((sum, bucket) => sum + bucket.unitsSold, 0);
  const totalDays = rawBuckets.reduce((sum, bucket) => sum + bucket.activeDays, 0);
  const avgPerDay = totalDays > 0 ? totalUnits / totalDays : 0;
  const averageRate = avgPerDay * multiplier;

  const points: SpeedflowChartPoint[] = rawBuckets.map((bucket) => {
    const ratePerDay = bucket.activeDays > 0 ? bucket.unitsSold / bucket.activeDays : 0;
    const rate = ratePerDay * multiplier;
    let level: SpeedflowPointLevel = "normal";
    if (avgPerDay <= 0 || ratePerDay === 0 || ratePerDay < avgPerDay * SLOW_SPEED_RATIO) {
      level = "slow";
    } else if (ratePerDay >= avgPerDay * HIGH_SPEED_RATIO) {
      level = "high";
    }
    return {
      key: bucket.key,
      startDate: bucket.startDate,
      endDate: bucket.endDate,
      activeDays: bucket.activeDays,
      unitsSold: bucket.unitsSold,
      ratePerDay,
      rate,
      level,
    };
  });

  return { points, averageRate };
}
