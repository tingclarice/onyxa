"use client";

import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { buildSpeedflowSeries } from "../core/speedflow-rules";
import type {
  BaseUnit,
  SpeedflowChartPoint,
  SpeedflowPointLevel,
  SpeedflowSegment,
} from "../types/inventory";
import {
  formatDays,
  formatQuantity,
  formatSpeedRate,
  type SpeedRatePeriod,
} from "./movement-format";

interface MovingSpeedChartProps {
  segments: SpeedflowSegment[];
  baseUnit: BaseUnit;
  period: SpeedRatePeriod;
}

interface ChartDatum extends SpeedflowChartPoint {
  label: string;
  fullLabel: string;
}

interface SpeedDotProps {
  cx?: number;
  cy?: number;
  payload?: ChartDatum;
  index?: number;
}

const LEVEL_COLORS: Record<SpeedflowPointLevel, string> = {
  high: "#059669",
  normal: "var(--primary)",
  slow: "#d97706",
};

const LEVEL_LABELS: Record<SpeedflowPointLevel, string> = {
  high: "Tinggi",
  normal: "Normal",
  slow: "Lambat",
};

const PERIOD_MULTIPLIER: Record<SpeedRatePeriod, number> = {
  daily: 1,
  weekly: 7,
  monthly: 30,
};

const shortDayMonth = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
const dayOnly = new Intl.DateTimeFormat("id-ID", {
  day: "numeric",
  timeZone: "UTC",
});
const monthYear = new Intl.DateTimeFormat("id-ID", {
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const axisNumber = new Intl.NumberFormat("id-ID", {
  maximumFractionDigits: 1,
});

function formatRangeLabel(startDate: string, endDate: string): string {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (startDate.slice(0, 7) === endDate.slice(0, 7)) {
    return `${dayOnly.format(start)}–${shortDayMonth.format(end)}`;
  }
  return `${shortDayMonth.format(start)}–${shortDayMonth.format(end)}`;
}

function formatPointLabels(
  point: SpeedflowChartPoint,
  period: SpeedRatePeriod,
): { label: string; fullLabel: string } {
  if (period === "daily") {
    const range = formatRangeLabel(point.startDate, point.endDate);
    return { label: range, fullLabel: range };
  }
  if (period === "weekly") {
    const start = new Date(`${point.startDate}T00:00:00Z`);
    const label = `Mg ${shortDayMonth.format(start)}`;
    return {
      label,
      fullLabel: `Minggu ${formatRangeLabel(point.startDate, point.endDate)}`,
    };
  }
  const monthDate = new Date(`${point.key}-01T00:00:00Z`);
  const label = monthYear.format(monthDate);
  return { label, fullLabel: label };
}

function SpeedChartTooltip({
  active,
  payload,
  baseUnit,
  period,
}: {
  active?: boolean;
  payload?: { payload?: ChartDatum }[];
  baseUnit: BaseUnit;
  period: SpeedRatePeriod;
}) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  return (
    <div className="rounded-lg border bg-background px-3 py-2 text-xs shadow-sm">
      <p className="font-semibold text-foreground">{point.fullLabel}</p>
      <p className="mt-1 tabular-nums text-foreground">
        Kecepatan: {formatSpeedRate(point.ratePerDay, baseUnit, period)}
      </p>
      <p className="tabular-nums text-muted-foreground">
        Terjual ±{formatQuantity(point.unitsSold, baseUnit)} dalam{" "}
        {formatDays(point.activeDays)}
      </p>
      <p className="mt-1 font-medium text-muted-foreground">
        Status: {LEVEL_LABELS[point.level]}
      </p>
    </div>
  );
}

function renderSpeedDot(radius: number) {
  return function SpeedDot({ cx, cy, payload, index }: SpeedDotProps) {
    if (typeof cx !== "number" || typeof cy !== "number" || !payload) {
      return <g key={`empty-${index ?? 0}`} />;
    }
    return (
      <circle
        key={payload.key}
        cx={cx}
        cy={cy}
        r={radius}
        fill={LEVEL_COLORS[payload.level]}
        stroke="var(--background)"
        strokeWidth={2}
      />
    );
  };
}

const renderDefaultDot = renderSpeedDot(4.5);
const renderActiveDot = renderSpeedDot(6.5);

export function MovingSpeedChart({
  segments,
  baseUnit,
  period,
}: MovingSpeedChartProps) {
  const series = buildSpeedflowSeries(segments, period);

  if (series.points.length === 0) {
    return (
      <p className="rounded-xl border border-dashed bg-muted/20 px-4 py-6 text-center text-sm text-muted-foreground">
        Belum cukup data untuk menampilkan grafik kecepatan jual.
      </p>
    );
  }

  const chartData: ChartDatum[] = series.points.map((point) => ({
    ...point,
    ...formatPointLabels(point, period),
  }));
  const averagePerDay = series.averageRate / PERIOD_MULTIPLIER[period];

  return (
    <div className="space-y-3 border-t pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full bg-emerald-600"
            />
            Tinggi
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full bg-primary"
            />
            Normal
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-full bg-amber-600"
            />
            Lambat
          </span>
        </div>
        <span className="font-medium tabular-nums text-muted-foreground">
          Rata-rata: {formatSpeedRate(averagePerDay, baseUnit, period)}
        </span>
      </div>

      <div
        className="h-56 w-full"
        role="group"
        aria-label="Grafik kecepatan jual barang"
      >
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            data={chartData}
            margin={{ left: 0, right: 16, top: 12, bottom: 0 }}
          >
            <CartesianGrid
              vertical={false}
              strokeDasharray="3 4"
              stroke="var(--border)"
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              fontSize={12}
              minTickGap={12}
            />
            <YAxis
              tickFormatter={(value: number) => axisNumber.format(value)}
              width={48}
              tickLine={false}
              axisLine={false}
              fontSize={12}
            />
            {series.averageRate > 0 && (
              <ReferenceLine
                y={series.averageRate}
                stroke="#71717a"
                strokeDasharray="4 4"
              />
            )}
            <Tooltip
              cursor={{ stroke: "var(--border)", strokeDasharray: "3 3" }}
              content={<SpeedChartTooltip baseUnit={baseUnit} period={period} />}
            />
            <Line
              type="monotone"
              dataKey="rate"
              stroke="var(--primary)"
              strokeWidth={2.5}
              dot={renderDefaultDot}
              activeDot={renderActiveDot}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
