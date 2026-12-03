import Link from "next/link";
import type { ItemMovement } from "../types/inventory";
import { MovementBadge } from "./movement-badge";
import { formatDays, formatQuantity } from "./movement-format";
import { SpeedflowBadge } from "./speedflow-badge";

/** /beranda card: unified 30-day Speedflow & FSN ranking, fastest first. */
export function SpeedflowMovementRanking({ items }: { items: ItemMovement[] }) {
  const ranked = [...items].sort(
    (a, b) =>
      b.speedflow.speedflowPerDay - a.speedflow.speedflowPerDay ||
      a.name.localeCompare(b.name, "id"),
  );

  return (
    <section className="min-w-0 self-start rounded-2xl border bg-card">
      <div className="space-y-1 p-5">
        <h2 className="text-lg font-semibold">Peringkat pergerakan barang</h2>
        <p className="text-sm text-muted-foreground">
          Kecepatan jual 30 hari terakhir berdasarkan rangkaian restock dan stock opname, diurutkan dari yang tercepat.
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[35rem] text-left text-sm">
          <thead className="border-y bg-muted/50 text-muted-foreground">
            <tr>
              {["Nama barang", "Kecepatan jual", "Perkiraan stok", "Status"].map((label) => (
                <th key={label} scope="col" className="px-4 py-3 font-medium">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y">
            {ranked.map((item) => (
              <tr key={item.itemId} className="hover:bg-muted/35">
                <th scope="row" className="px-4 py-3 font-medium">
                  <Link
                    href={`/barang/${item.itemId}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {item.name}
                  </Link>
                </th>
                <td className="px-4 py-3">
                  <SpeedflowBadge speedflow={item.speedflow} baseUnit={item.baseUnit} />
                </td>
                <td className="px-4 py-3 tabular-nums">
                  {item.speedflow.estCurrentStock !== null ? (
                    <>
                      <span>{formatQuantity(item.speedflow.estCurrentStock, item.baseUnit)}</span>
                      {item.speedflow.daysOnHand !== null && (
                        <div className="text-xs text-muted-foreground">
                          ±{formatDays(item.speedflow.daysOnHand)}
                        </div>
                      )}
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3">
                  <MovementBadge fsn={item.fsn} />
                </td>
              </tr>
            ))}
            {!ranked.length && (
              <tr>
                <td colSpan={4} className="p-5 text-muted-foreground">
                  Belum ada data pergerakan barang.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
