import type { BaseUnit, ItemMovement } from "../types/inventory";

// Display text for movement numbers (formatting only, no rules).

const UNIT_LABELS: Record<BaseUnit, string> = { KG: "kg", LITER: "liter", PCS: "pcs" };

const numberFormatter = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });

export function unitLabel(unit: BaseUnit): string {
  return UNIT_LABELS[unit];
}

/** "2 kg/hari", "0,7 liter/hari" */
export function formatPerDay(amount: number, unit: BaseUnit): string {
  return `${numberFormatter.format(amount)} ${unitLabel(unit)}/hari`;
}

/** "2 kg", "0,5 liter" */
export function formatQuantity(amount: number, unit: BaseUnit): string {
  return `${numberFormatter.format(amount)} ${unitLabel(unit)}`;
}

export function formatDays(days: number): string {
  return `${numberFormatter.format(Math.round(days))} hari`;
}

/** One short line summarizing FSN status, speedflow, and days on hand. */
export function describeMovement(item: ItemMovement): string {
  const { fsn, speedflow, baseUnit } = item;
  const speed = formatPerDay(speedflow.speedflowPerDay, baseUnit);
  const dohText =
    speedflow.daysOnHand !== null ? ` · perkiraan habis ${formatDays(speedflow.daysOnHand)}` : "";

  switch (fsn.status) {
    case "NEW_ITEM":
      return `Barang baru (< 7 hari) · kecepatan ${speed}`;
    case "OUT_OF_STOCK":
      return `Stok kosong (0 ${unitLabel(baseUnit)}) · kecepatan ${speed}`;
    case "NEEDS_COUNT":
      return "Belum ada pergerakan 30 hari terakhir. Catat stock opname untuk memastikan stok.";
    case "DEAD_STOCK":
      return `Stok mati: tidak ada penjualan dalam 30 hari dengan sisa stok ${formatQuantity(speedflow.todaysAmount ?? 0, baseUnit)}.`;
    case "SLOW_MOVING":
      return `Pergerakan lambat (${speed}${dohText})`;
    case "FAST_MOVING":
      return `Pergerakan cepat (${speed}${dohText})`;
    case "NORMAL":
      return `Pergerakan normal (${speed}${dohText})`;
  }
}
