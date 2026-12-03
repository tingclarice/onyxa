"use client";

import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatDate, formatRupiah } from "@/lib/utils/format";
import type { PriceSeriesPoint } from "../types/pricing";
import { formatSignedPercent } from "./price-variance-badge";

const compactAxis = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});

function formatShortDate(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return isoDate;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

function dotColor(alertLevel: PriceSeriesPoint["alertLevel"]): string {
  if (alertLevel === "CRITICAL") return "#dc2626";
  if (alertLevel === "WARNING") return "#d97706";
  if (alertLevel === "PRICE_DROP") return "#16a34a";
  return "#059669";
}

interface PriceTooltipPayload {
  payload?: PriceSeriesPoint;
}

function PriceTrendTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: PriceTooltipPayload[];
}) {
  const pt = payload?.[0]?.payload;
  if (!active || !pt) return null;

  return (
    <div className="min-w-52 rounded-xl border bg-popover p-3 text-xs text-popover-foreground shadow-lg">
      <p className="font-semibold">{formatDate(pt.date)}</p>
      <p className="mb-2 border-b pb-1.5 text-muted-foreground">
        {pt.supplierName} · {pt.normalizedQuantity} {pt.normalizedUnit.toLowerCase()}
      </p>
      <div className="space-y-1.5 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className="size-2 rounded-full bg-emerald-600" />
            Harga aktual
          </span>
          <span className="font-semibold">{formatRupiah(pt.unitPrice)}</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className="size-2 rounded-full bg-amber-500" />
            Baseline EMA
          </span>
          <span className="font-medium text-muted-foreground">
            {formatRupiah(pt.emaUnitPrice)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t pt-1.5">
          <span className="text-muted-foreground">Varians (PPV)</span>
          <span
            className={
              pt.variancePercent > 0
                ? "font-semibold text-amber-700 dark:text-amber-400"
                : pt.variancePercent < 0
                  ? "font-semibold text-emerald-700 dark:text-emerald-400"
                  : "font-medium text-muted-foreground"
            }
          >
            {formatSignedPercent(pt.variancePercent)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function PriceTrendChart({ series }: { series: PriceSeriesPoint[] }) {
  const minPoint = series.reduce((best, cur) =>
    cur.unitPrice < best.unitPrice ? cur : best,
  );
  const maxPoint = series.reduce((best, cur) =>
    cur.unitPrice > best.unitPrice ? cur : best,
  );

  const allValues = series.flatMap((s) => [s.unitPrice, s.emaUnitPrice]);
  const rawMin = Math.min(...allValues);
  const rawMax = Math.max(...allValues);
  const pad = Math.max(100, Math.round((rawMax - rawMin) * 0.15));
  const yMin = Math.max(0, rawMin - pad);
  const yMax = rawMax + pad;

  return (
    <div className="rounded-xl border bg-muted/20 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <span aria-hidden className="h-0.5 w-4 rounded-full bg-emerald-600" />
            Harga aktual
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span
              aria-hidden
              className="h-0.5 w-4 border-t-2 border-dashed border-amber-500"
            />
            Baseline EMA
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-muted-foreground tabular-nums">
          <span>
            Terendah:{" "}
            <strong className="text-emerald-700 dark:text-emerald-400">
              {formatRupiah(minPoint.unitPrice)}
            </strong>
          </span>
          <span>
            Tertinggi:{" "}
            <strong className="text-foreground">
              {formatRupiah(maxPoint.unitPrice)}
            </strong>
          </span>
        </div>
      </div>

      <div
        className="h-60 w-full"
        role="img"
        aria-label="Grafik tren harga aktual dibandingkan baseline EMA"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={series}
            margin={{ left: 4, right: 16, top: 8, bottom: 8 }}
          >
            <defs>
              <linearGradient id="priceAreaFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#059669" stopOpacity={0.22} />
                <stop offset="100%" stopColor="#059669" stopOpacity={0.01} />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 4"
              stroke="var(--border)"
            />
            <XAxis
              dataKey="date"
              tickFormatter={formatShortDate}
              minTickGap={24}
              tickMargin={12}
              padding={{ left: 18, right: 14 }}
              tickLine={false}
              axisLine={false}
              fontSize={12}
              tick={{ fill: "var(--muted-foreground)" }}
            />
            <YAxis
              domain={[yMin, yMax]}
              tickFormatter={(value: number) => `Rp${compactAxis.format(value)}`}
              width={78}
              tickMargin={10}
              tickLine={false}
              axisLine={false}
              fontSize={12}
              tick={{ fill: "var(--muted-foreground)" }}
            />
            <Tooltip content={<PriceTrendTooltip />} />
            <Area
              type="monotone"
              dataKey="unitPrice"
              stroke="#059669"
              strokeWidth={2.5}
              fill="url(#priceAreaFill)"
              dot={(props) => {
                const { cx, cy, payload } = props as {
                  cx?: number;
                  cy?: number;
                  payload?: PriceSeriesPoint;
                };
                if (cx === undefined || cy === undefined || !payload) {
                  return <g key="empty" />;
                }
                return (
                  <circle
                    key={payload.receiptLineId}
                    cx={cx}
                    cy={cy}
                    r={4.5}
                    fill={dotColor(payload.alertLevel)}
                    stroke="var(--card)"
                    strokeWidth={1.5}
                  />
                );
              }}
              activeDot={{ r: 6, strokeWidth: 2 }}
            />
            <Line
              type="monotone"
              dataKey="emaUnitPrice"
              stroke="#f59e0b"
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={false}
              activeDot={{ r: 4, fill: "#f59e0b" }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <p className="mt-2 border-t pt-2 text-xs text-muted-foreground tabular-nums">
        Periode: {formatDate(series[0].date)} –{" "}
        {formatDate(series[series.length - 1].date)} ({series.length} transaksi)
      </p>
    </div>
  );
}
