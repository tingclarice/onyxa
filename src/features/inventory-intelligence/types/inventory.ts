// Shapes for detecting items that are slowing down and computing adaptive speedflow.
// A reseller buys an item again when it has sold out, so the purchase history
// tells how fast each item is used up ("burn rate"), while optional Stock Opname
// anchors calibrate true velocity and unit/COGS reconciliation.

import { z } from "zod";

export type BaseUnit = "KG" | "LITER" | "PCS";

export type StockSnapshotSource = "INLINE_RESTOCK" | "STANDALONE_OPNAME";

/** One verified physical shelf count checkpoint, in the item's base unit. */
export interface StockSnapshotRecord {
  id: string;
  itemId: string;
  source: StockSnapshotSource;
  receiptLineId: string | null;
  countedQty: number;
  postEventStock: number;
  /** ISO-8601 timestamp used for chronological ordering. */
  recordedAt: string;
  /** ISO-8601 creation timestamp (tie-breaker only). */
  createdAt: string;
}

/** One saved restock line in the item's base unit, with identity for boundary exclusion. */
export interface RestockEvent {
  receiptLineId: string;
  /** Receipt date, YYYY-MM-DD. */
  date: string;
  /** ISO-8601 timestamp matching receiptDate. */
  recordedAt: string;
  /** Quantity in the item's base unit (kg, liter, or pcs). */
  quantity: number;
  /** Net line cost in Rupiah, used for weighted average COGS. */
  lineTotal: number;
  createdAt: string;
}

export type SpeedflowConfidence = "CALIBRATED" | "ESTIMATED";

export type FsnStatus =
  | "NEW_ITEM"
  | "OUT_OF_STOCK"
  | "NEEDS_COUNT"
  | "DEAD_STOCK"
  | "SLOW_MOVING"
  | "FAST_MOVING"
  | "NORMAL";

export interface FsnClassification {
  status: FsnStatus;
  recommendedAction: string | null;
}

export interface SpeedflowSegment {
  startDate: string;
  endDate: string;
  days: number;
  unitsSold: number;
  hasCountDiscrepancy: boolean;
}

export type SpeedflowChartPeriod = "daily" | "weekly" | "monthly";
export type SpeedflowPointLevel = "high" | "normal" | "slow";

export interface SpeedflowChartPoint {
  /** Stable bucket key (segment range, ISO week start YYYY-MM-DD, or YYYY-MM). */
  key: string;
  startDate: string;
  endDate: string;
  activeDays: number;
  unitsSold: number;
  /** Normalized pace in units/day before period multiplier. */
  ratePerDay: number;
  /** Displayed value scaled to the selected period (x1, x7, or x30). */
  rate: number;
  level: SpeedflowPointLevel;
}

export interface SpeedflowChartSeries {
  points: SpeedflowChartPoint[];
  /** Weighted average pace scaled to the selected period (x1, x7, or x30). */
  averageRate: number;
}

/** Live operational velocity (Mode 1: Unified 30-day Segment-Chain). */
export interface SpeedflowResult {
  speedflowPerDay: number;
  confidence: SpeedflowConfidence;
  windowDays: 30;
  todaysAmount: number | null;
  estCurrentStock: number | null;
  daysOnHand: number | null;
  daysSinceLastEvent: number | null;
  lastEventDate: string | null;
  firstEventDate: string | null;
  hasCountDiscrepancy: boolean;
  completedSegments: number;
  segments: SpeedflowSegment[];
}

/** Retroactive anchor-to-anchor reconciliation (Mode 2: unit & COGS). */
export interface OpnameAuditResult {
  fromSnapshot: StockSnapshotRecord;
  toSnapshot: StockSnapshotRecord;
  days: number;
  restockedQty: number;
  actualUnitsOut: number;
  auditSpeedflow: number;
  weightedAverageUnitCost: number | null;
  actualCOGS: number | null;
  hasCountDiscrepancy: boolean;
}

export const CreateStockOpnameInputSchema = z.object({
  itemId: z.uuid({ error: "ID barang tidak valid." }),
  countedQty: z
    .number({ error: "Jumlah stok fisik harus berupa angka." })
    .nonnegative({ error: "Jumlah stok fisik tidak boleh kurang dari 0." }),
  recordedAt: z.iso.date({ error: "Tanggal stock opname tidak valid." }),
});

export type CreateStockOpnameInput = z.infer<typeof CreateStockOpnameInputSchema>;

export class StockOpnameError extends Error {}

/** One purchase of an item, in the item's base unit. */
export interface ItemPurchase {
  /** Receipt date, YYYY-MM-DD. */
  date: string;
  /** Quantity in the item's base unit (kg, liter or pcs). */
  quantity: number;
}

/** The most recent receipt line for an item, for display. */
export interface LastPurchaseDetails {
  date: string;
  supplierName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
}

/** Everything known about how an item has been bought. */
export interface ItemPurchaseHistory {
  category?: string | null;
  itemId: string;
  name: string;
  baseUnit: BaseUnit;
  /** Purchases usable for burn rate, oldest first. */
  purchases: ItemPurchase[];
  /** Individual saved receipt lines in baseUnit, for Speedflow & Opname Audit. */
  restocks?: RestockEvent[];
  lastPurchase: LastPurchaseDetails | null;
}

/** The item's movement, as judged from its burn rate. */
export type MovementStatus =
  | {
      kind: "not_enough_data";
      /** Purchase days found so far (at least MIN_PURCHASES are needed). */
      purchaseDays: number;
    }
  | {
      kind: "normal" | "slowing";
      /** Usual amount used per day (EMA), in the base unit. */
      usualBurnRatePerDay: number;
      /** Highest possible current amount per day: last quantity ÷ days since it was bought. */
      currentBurnRatePerDay: number;
      /** How much the burn rate dropped, in %. 0 when it has not dropped. */
      burnRateDropPercent: number;
      /** How many days the last purchase should last at the usual burn rate. */
      expectedDaysToRunOut: number;
      /** When the last purchase should have run out, YYYY-MM-DD. */
      expectedRunOutDate: string;
      daysSinceLastPurchase: number;
      /** Whole days past the expected run-out date. 0 when not late. */
      restockDelayDays: number;
    };

export interface ItemMovement {
  category?: string | null;
  itemId: string;
  name: string;
  baseUnit: BaseUnit;
  averageUnitPrice?: number | null;
  lastPurchase: LastPurchaseDetails | null;
  fsn: FsnClassification;
  speedflow: SpeedflowResult;
}

export interface ItemMovementDetail extends ItemMovement {
  /** Purchases used for the calculation, newest first. */
  purchases: ItemPurchase[];
  /** Physical stock count checkpoints, newest first. */
  snapshots: StockSnapshotRecord[];
  /** Retroactive anchor-to-anchor reconciliations, newest first. */
  audits: OpnameAuditResult[];
  /** All chronological segments (oldest first) for the moving-speed chart. */
  allSegments: SpeedflowSegment[];
  /** ISO-8601 timestamp when the next standalone opname is allowed, or null if ready. */
  nextOpnameAllowedAt: string | null;
}

/** What the home-screen warning card needs. */
export interface SlowMovingWarnings {
  /** False when the owner turned slow-moving alerts off in Pengaturan. */
  enabled: boolean;
  slowingItems: ItemMovement[];
}
