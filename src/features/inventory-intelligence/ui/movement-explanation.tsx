import type { ItemMovementDetail } from "../types/inventory";
import { MovementBadge } from "./movement-badge";
import { formatDays, formatPerDay, formatQuantity } from "./movement-format";

/** Item page: unified 30-day Speedflow & FSN metrics behind the badges, in plain words. */
export function MovementExplanation({ item }: { item: ItemMovementDetail }) {
  const { fsn, speedflow, baseUnit } = item;
  const confidenceText =
    speedflow.confidence === "CALIBRATED"
      ? "Terverifikasi (dengan stock opname ≤ 30 hari)"
      : "Perkiraan (dari restock 30 hari)";
  const highlightAction = fsn.status === "DEAD_STOCK" || fsn.status === "SLOW_MOVING";

  return (
    <section
      aria-labelledby="movement-title"
      className="space-y-4 rounded-2xl border bg-card p-4 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="movement-title" className="text-lg font-semibold">
          Ringkasan Pergerakan &amp; FSN
        </h2>
        <MovementBadge fsn={fsn} />
      </div>

      <dl className="grid gap-4 sm:grid-cols-2">
        <Fact
          label="Kecepatan jual (30 hari)"
          value={formatPerDay(speedflow.speedflowPerDay, baseUnit)}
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
          label="Perkiraan habis (DOH)"
          value={speedflow.daysOnHand !== null ? formatDays(speedflow.daysOnHand) : "—"}
        />
        <Fact
          label="Segmen selesai (30 hari)"
          value={`${speedflow.completedSegments} segmen`}
        />
        {fsn.recommendedAction && (
          <Fact
            label="Rekomendasi tindakan"
            value={fsn.recommendedAction}
            highlight={highlightAction}
          />
        )}
      </dl>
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
