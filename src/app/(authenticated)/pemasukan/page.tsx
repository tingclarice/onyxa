import Link from "next/link";
import { getSettlementHistory } from "@/features/business-finance/ui/queries";
import { SettlementForm } from "@/features/business-finance/ui/settlement-form";
import { SettlementRowActions } from "@/features/business-finance/ui/settlement-row-actions";
import { formatDate, formatRupiah } from "@/lib/utils/format";

export const instant = false;

export default async function PemasukanPage({ searchParams }: PageProps<"/pemasukan">) {
  const param = (await searchParams).page;
  const parsed = typeof param === "string" ? Number(param) : 1;
  const page = Number.isSafeInteger(parsed) && parsed > 0 && parsed <= 1000000 ? parsed : 1;
  const { entries, hasNext, today } = await getSettlementHistory(page);
  const totalCash = entries.reduce((sum, entry) => sum + entry.cash, 0);
  const totalQris = entries.reduce((sum, entry) => sum + entry.qris, 0);
  return <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6 sm:px-6 md:py-10">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <div><h1 className="text-2xl font-bold tracking-tight md:text-3xl">Pemasukan</h1>
        <p className="mt-1 text-muted-foreground">Riwayat setoran usaha dari Tunai dan QRIS.</p></div>
      <SettlementForm today={today} />
    </header>
    <div className="table-scroll max-h-[70vh] overflow-auto rounded-xl border bg-card">
      <table className="w-full min-w-[35rem] border-collapse text-left text-sm tabular-nums">
        <caption className="sr-only">Riwayat pencatatan pemasukan</caption>
        <thead className="sticky top-0 z-30 border-b-2 border-border bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          <tr className="divide-x divide-border/50">
            <th className="w-10 px-2 py-2.5 text-center" scope="col">No.</th>
            {["Tanggal", "Tunai", "QRIS", "Jumlah setoran", "Dicatat oleh"].map((label) =>
              <th key={label} className="px-3 py-2.5" scope="col">{label}</th>)}
            <th className="px-3 py-2.5 text-right" scope="col">Aksi</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/70">{entries.map((entry, index) => (
          <tr key={entry.id} className="divide-x divide-border/40 even:bg-muted/25 hover:bg-muted/50">
            <td className="w-10 px-2 py-2.5 text-center text-xs text-muted-foreground tabular-nums">{index + 1}</td>
            <td className="px-3 py-2.5">{formatDate(entry.date)}</td>
            <td className="px-3 py-2.5">{formatRupiah(entry.cash)}</td>
            <td className="px-3 py-2.5">{formatRupiah(entry.qris)}</td>
            <td className="px-3 py-2.5 font-semibold">{formatRupiah(entry.cash + entry.qris)}</td>
            <td className="px-3 py-2.5">{entry.member}</td>
            <td className="whitespace-nowrap px-3 py-2.5 text-right">
              <SettlementRowActions
                id={entry.id}
                date={entry.date}
                cash={entry.cash}
                qris={entry.qris}
                today={today}
              />
            </td>
          </tr>
        ))}
          {!entries.length && <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">Belum ada setoran di halaman ini.</td></tr>}
        </tbody>
        {entries.length > 0 && (
          <tfoot className="border-t-2 border-border bg-muted/50 font-semibold">
            <tr className="divide-x divide-border/50">
              <td colSpan={2} className="px-3 py-2.5 text-right text-xs uppercase tracking-wide text-muted-foreground">
                Total ({entries.length} setoran)
              </td>
              <td className="px-3 py-2.5">{formatRupiah(totalCash)}</td>
              <td className="px-3 py-2.5">{formatRupiah(totalQris)}</td>
              <td className="px-3 py-2.5">{formatRupiah(totalCash + totalQris)}</td>
              <td colSpan={2} className="px-3 py-2.5" />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
    {(page > 1 || hasNext) && <nav aria-label="Halaman riwayat" className="flex gap-5 text-sm">
      {page > 1 && <Link className="underline" href={`/pemasukan?page=${page - 1}`}>Sebelumnya</Link>}
      {hasNext && <Link className="underline" href={`/pemasukan?page=${page + 1}`}>Berikutnya</Link>}
    </nav>}
  </div>;
}
