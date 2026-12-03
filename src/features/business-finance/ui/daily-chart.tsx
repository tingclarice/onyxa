"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatRupiah } from "@/lib/utils/format";
import type { FinanceDashboard } from "../types/finance";

const axisNumber = new Intl.NumberFormat("id-ID", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const dateLabels = {
  day: new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }),
  month: new Intl.DateTimeFormat("id-ID", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }),
  year: new Intl.DateTimeFormat("id-ID", {
    year: "numeric",
    timeZone: "UTC",
  }),
};
const fullDate = new Intl.DateTimeFormat("id-ID", {
  dateStyle: "long",
  timeZone: "UTC",
});
const titles = {
  day: "Arus kas harian",
  month: "Arus kas bulanan",
  year: "Arus kas tahunan",
};

interface CashFlowTooltipEntry {
  dataKey?: string;
  value?: number;
}

function CashFlowTooltip({
  active,
  payload,
  label,
  formatter,
}: {
  active?: boolean;
  payload?: CashFlowTooltipEntry[];
  label?: string;
  formatter: Intl.DateTimeFormat;
}) {
  if (!active || !payload?.length || !label) return null;
  const income =
    Number(payload.find((entry) => entry.dataKey === "income")?.value ?? 0);
  const expense =
    Number(payload.find((entry) => entry.dataKey === "expense")?.value ?? 0);
  const net = income - expense;

  return (
    <div className="min-w-48 rounded-xl border bg-popover p-3 text-xs text-popover-foreground shadow-lg">
      <p className="mb-2 border-b pb-1.5 font-semibold">
        {formatter.format(new Date(String(label)))}
      </p>
      <div className="space-y-1.5 tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className="size-2 rounded-full bg-emerald-600" />
            Uang masuk
          </span>
          <span className="font-semibold text-emerald-700 dark:text-emerald-400">
            {formatRupiah(income)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span aria-hidden className="size-2 rounded-full bg-amber-600" />
            Belanja
          </span>
          <span className="font-semibold text-amber-700 dark:text-amber-400">
            {formatRupiah(expense)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4 border-t pt-1.5 font-semibold">
          <span>Selisih bersih</span>
          <span
            className={
              net >= 0
                ? "text-emerald-700 dark:text-emerald-400"
                : "text-destructive"
            }
          >
            {net >= 0 ? "+" : ""}
            {formatRupiah(net)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function CashFlowChart({
  cashFlow,
  chartInterval,
}: Pick<FinanceDashboard, "cashFlow" | "chartInterval">) {
  const label = dateLabels[chartInterval];
  const tooltipLabel = chartInterval === "day" ? fullDate : label;
  const totalIncome = cashFlow.reduce((sum, item) => sum + item.income, 0);
  const totalExpense = cashFlow.reduce((sum, item) => sum + item.expense, 0);
  const netCashFlow = totalIncome - totalExpense;
  const hasData = totalIncome > 0 || totalExpense > 0;

  return (
    <section className="min-w-0 rounded-2xl border bg-card p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{titles[chartInterval]}</h2>
          <p className="text-xs text-muted-foreground">
            Perbandingan uang masuk dan belanja pada periode terpilih.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-4 text-xs tabular-nums">
          <div className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full bg-emerald-600" />
            <span className="text-muted-foreground">Masuk:</span>
            <span className="font-semibold">{formatRupiah(totalIncome)}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span aria-hidden className="size-2.5 rounded-full bg-amber-600" />
            <span className="text-muted-foreground">Belanja:</span>
            <span className="font-semibold">{formatRupiah(totalExpense)}</span>
          </div>
          <div className="rounded-md bg-muted/60 px-2 py-1 font-semibold">
            <span className="text-muted-foreground font-normal">Bersih: </span>
            <span
              className={
                netCashFlow >= 0
                  ? "text-emerald-700 dark:text-emerald-400"
                  : "text-destructive"
              }
            >
              {netCashFlow >= 0 ? "+" : ""}
              {formatRupiah(netCashFlow)}
            </span>
          </div>
        </div>
      </div>

      {hasData ? (
        <div
          className="h-72 w-full"
          role="group"
          aria-label="Perbandingan setoran dan belanja dalam rupiah"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={cashFlow}
              barGap={4}
              margin={{ left: 4, right: 12, top: 8, bottom: 8 }}
            >
              <CartesianGrid
                vertical={false}
                strokeDasharray="3 4"
                stroke="var(--border)"
              />
              <XAxis
                dataKey="date"
                tickFormatter={(date: string) => label.format(new Date(date))}
                minTickGap={16}
                tickMargin={12}
                padding={{ left: 10, right: 10 }}
                tickLine={false}
                axisLine={false}
                fontSize={12}
                tick={{ fill: "var(--muted-foreground)" }}
              />
              <YAxis
                tickFormatter={(value: number) =>
                  value === 0 ? "0" : `Rp${axisNumber.format(value)}`
                }
                width={76}
                tickMargin={10}
                tickLine={false}
                axisLine={false}
                fontSize={12}
                tick={{ fill: "var(--muted-foreground)" }}
              />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                content={<CashFlowTooltip formatter={tooltipLabel} />}
              />
              <Bar
                name="Uang masuk"
                dataKey="income"
                fill="#059669"
                maxBarSize={28}
                radius={[5, 5, 0, 0]}
              />
              <Bar
                name="Belanja"
                dataKey="expense"
                fill="#d97706"
                maxBarSize={28}
                radius={[5, 5, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <div className="flex h-48 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">
          Belum ada data pemasukan atau belanja pada periode ini.
        </div>
      )}
    </section>
  );
}
