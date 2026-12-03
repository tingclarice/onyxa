import { formatRupiah } from "@/lib/utils/format";
import type { FinanceDashboard, Ranking } from "../types/finance";

export function SummaryCards({ data }: { data: FinanceDashboard }) {
  const cards = [
    ["Total uang masuk", formatRupiah(data.income), "Tunai dan QRIS"],
    ["Pengeluaran belanja", formatRupiah(data.expense), "Total nota tersimpan"],
    ["Estimasi profit bersih", formatRupiah(data.balance), "Selisih kas masuk dan belanja"],
    ["Rata-rata setoran per hari", data.average === null ? "—" : formatRupiah(data.average),
      data.depositDays ? `Dari ${data.depositDays} hari dengan setoran` : "Belum ada hari dengan setoran"],
  ];
  return <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{cards.map(([label, value, note]) =>
    <div key={label} className="rounded-2xl border bg-card p-5">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-3 break-words text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
      <dd className="mt-1 text-xs text-muted-foreground">{note}</dd>
    </div>)}</dl>;
}

const number = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 3 });
export function MovementRanking({ items }: { items: Ranking[] }) {
  const totalAmount = items.reduce((sum, item) => sum + item.amount, 0);
  return <section className="min-w-0 self-start rounded-xl border bg-card">
    <div className="space-y-1 p-5"><h2 className="text-lg font-semibold">Peringkat pergerakan barang</h2>
      <p className="text-sm text-muted-foreground">Diurutkan dari jeda restock terpendek dalam periode yang dipilih. Cepat jika rata-rata 7 hari atau kurang.</p></div>
    <div className="table-scroll max-h-[70vh] overflow-auto"><table className="w-full min-w-[35rem] border-collapse text-left text-sm">
      <thead className="sticky top-0 z-30 border-y-2 border-border bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <tr className="divide-x divide-border/50">
          <th scope="col" className="w-10 px-2 py-2.5 text-center">No.</th>
          {["Nama barang","Total qty masuk","Total nominal","Rata-rata restock","Status"].map((label) =>
            <th key={label} scope="col" className="px-3 py-2.5">{label}</th>)}
        </tr>
      </thead>
      <tbody className="divide-y divide-border/70">{items.map((item, index) => (
        <tr key={item.key} className="divide-x divide-border/40 even:bg-muted/25 hover:bg-muted/50">
          <td className="w-10 px-2 py-2.5 text-center text-xs text-muted-foreground tabular-nums">{index + 1}</td>
          <th scope="row" className="px-3 py-2.5 font-medium">{item.name}</th>
          <td className="px-3 py-2.5">{item.quantities.map(([unit, qty]) => number.format(qty) + " " + unit).join(" + ")}</td>
          <td className="px-3 py-2.5 tabular-nums">{formatRupiah(item.amount)}</td>
          <td className="px-3 py-2.5">{item.interval === null ? "—" : number.format(item.interval) + " hari"}</td>
          <td className="px-3 py-2.5">{item.status}</td>
        </tr>
      ))}
      {!items.length && <tr><td colSpan={6} className="p-5 text-muted-foreground">Belum ada barang dari nota pada periode ini.</td></tr>}</tbody>
      {items.length > 0 && (
        <tfoot className="border-t-2 border-border bg-muted/50 font-semibold">
          <tr className="divide-x divide-border/50">
            <td colSpan={3} className="px-3 py-2.5 text-right text-xs uppercase tracking-wide text-muted-foreground">
              Total ({items.length} barang)
            </td>
            <td className="px-3 py-2.5 tabular-nums">{formatRupiah(totalAmount)}</td>
            <td colSpan={2} className="px-3 py-2.5" />
          </tr>
        </tfoot>
      )}
    </table></div>
  </section>;
}

const colors = ["#059669", "#2563eb", "#d97706", "#db2777", "#0891b2", "#7c3aed", "#64748b"];
export function CompositionChart({ title, parts }: { title: string; parts: { name: string; value: number }[] }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const sorted = [...parts].sort((a, b) => b.value - a.value);
  let end = 0;
  const stops: string[] = [];
  for (const [index, part] of sorted.entries()) {
    const start = end;
    end += total ? (part.value / total) * 100 : 0;
    stops.push(`${colors[index % colors.length]} ${start}% ${end}%`);
  }
  const topPart = sorted[0];
  const topPercent = total && topPart ? Math.round((topPart.value / total) * 100) : 0;

  return (
    <section className="rounded-2xl border bg-card p-5">
      <div className="mb-4 flex items-baseline justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {total > 0 && (
          <span className="text-xs font-medium text-muted-foreground tabular-nums">
            Total {formatRupiah(total)}
          </span>
        )}
      </div>
      {total ? (
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div
            aria-hidden
            className="mx-auto grid size-32 shrink-0 place-items-center rounded-full shadow-xs sm:mx-0"
            style={{ background: `conic-gradient(${stops.join(", ")})` }}
          >
            <div className="flex size-20 flex-col items-center justify-center rounded-full bg-card px-1 text-center">
              <span className="text-base font-bold leading-none tabular-nums">
                {topPercent}%
              </span>
              <span className="mt-1 line-clamp-1 max-w-16 text-[10px] text-muted-foreground">
                {topPart?.name}
              </span>
            </div>
          </div>
          <ul className="min-w-0 flex-1 space-y-2.5">
            {sorted.map((part, index) => {
              const pct = total ? (part.value / total) * 100 : 0;
              const color = colors[index % colors.length];
              return (
                <li key={part.name} className="space-y-1 text-sm">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ background: color }}
                      />
                      <span className="truncate font-medium">{part.name}</span>
                    </span>
                    <span className="shrink-0 text-xs font-semibold tabular-nums">
                      {number.format(Math.round(pct * 10) / 10)}%
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.max(2, pct)}%`, background: color }}
                    />
                  </div>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {formatRupiah(part.value)}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">
          Belum ada nominal untuk periode ini.
        </p>
      )}
    </section>
  );
}
