"use client";

import { useState } from "react";
import type { ItemMovementDetail } from "../types/inventory";
import { MovementBadge } from "./movement-badge";
import { MovingSpeedChart } from "./moving-speed-chart";
import {
  formatDays,
  formatQuantity,
  formatSpeedRate,
  SPEED_RATE_PERIODS,
  type SpeedRatePeriod,
} from "./movement-format";

/** Item page: plain-language movement & stock metrics behind the badges. */
export function MovementExplanation({ item }: { item: ItemMovementDetail }) {
  const [period, setPeriod] = useState<SpeedRatePeriod>("daily");
  const { fsn, speedflow, baseUnit } = item;
  const confidenceText =
    speedflow.confidence === "CALIBRATED"
      ? "Terverifikasi (dengan stock opname ≤ 30 hari)"
      : "Perkiraan (dari restock 30 hari)";
  const highlightAction = fsn.status === "DEAD_STOCK" || fsn.status === "SLOW_MOVING";
  const hasCalculableSpeed =
    speedflow.speedflowPerDay > 0 ||
    speedflow.segments.some((segment) => segment.days > 0);

  return (
    <section
      aria-labelledby="movement-title"
      className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="movement-title" className="text-lg font-semibold">
          Pergerakan Barang
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Rentang kecepatan jual"
            className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs"
          >
            {SPEED_RATE_PERIODS.map((option) => {
              const active = period === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setPeriod(option.value)}
                  className={`rounded-md px-2.5 py-1 font-medium transition-colors ${
                    active
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <dl className="grid gap-4 sm:grid-cols-2">
        <Fact
          label="Kecepatan jual"
          value={
            hasCalculableSpeed
              ? formatSpeedRate(speedflow.speedflowPerDay, baseUnit, period)
              : "Belum dapat dihitung"
          }
        />
        <Fact label="Tingkat keyakinan" value={confidenceText} />
        <Fact
          label="Perkiraan sisa stok saat ini"
          value={
            speedflow.estCurrentStock !== null
              ? formatQuantity(speedflow.estCurrentStock, baseUnit)
              : "—"
          }
        />
        <Fact
          label="Stok cukup untuk"
          value={speedflow.daysOnHand !== null ? formatDays(speedflow.daysOnHand) : "—"}
        />
        {fsn.recommendedAction && (
          <Fact
            label="Saran tindakan"
            value={fsn.recommendedAction}
            highlight={highlightAction}
          />
        )}
      </dl>

      <MovingSpeedChart
        segments={item.allSegments}
        baseUnit={baseUnit}
        period={period}
      />
    </section>
  );
}

function Fact({
  label,
  value,
  highlight = false,
}: {
  label: string;
  value: string;
  highlight?: boolean;
}) {
  return (
    <div className="space-y-1">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={`text-base font-semibold tabular-nums ${highlight ? "text-amber-800 dark:text-amber-200" : ""}`}
      >
        {value}
      </dd>
    </div>
  );
}
