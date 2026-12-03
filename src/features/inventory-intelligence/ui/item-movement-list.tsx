"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ArrowUpDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDate, formatRupiah } from "@/lib/utils/format";
import type { ItemMovement } from "../types/inventory";
import { CatalogItemControls } from "./catalog-item-controls";
import { MovementBadge } from "./movement-badge";
import { describeMovement, formatDays, formatQuantity, unitLabel } from "./movement-format";

type SortKey = "name" | "averagePrice" | "lastPurchase" | "movement";
type SortDir = "asc" | "desc";
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

const FSN_SORT_RANK: Record<ItemMovement["fsn"]["status"], number> = {
  DEAD_STOCK: 6,
  SLOW_MOVING: 5,
  NEEDS_COUNT: 4,
  OUT_OF_STOCK: 3,
  NORMAL: 2,
  FAST_MOVING: 1,
  NEW_ITEM: 0,
};

function movementRank(item: ItemMovement): number {
  return FSN_SORT_RANK[item.fsn.status];
}

export function ItemMovementList({ items, priceCells, canOpenDetail }: {
  canOpenDetail: boolean;
  items: ItemMovement[];
  priceCells: Record<string, ReactNode>;
}) {
  const [search, setSearch] = useState("");
  const [sortKey, setSortKey] = useState<SortKey>("name");
  const [sortDir, setSortDir] = useState<SortDir>("asc");
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState<number>(1);

  const query = search.trim().toLocaleLowerCase("id-ID");
  const visibleItems = useMemo(
    () => items.filter((item) => item.name.toLocaleLowerCase("id-ID").includes(query)),
    [items, query],
  );

  const sortedItems = useMemo(() => {
    const list = [...visibleItems];
    const dir = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      if (sortKey === "name") return a.name.localeCompare(b.name, "id-ID") * dir;
      if (sortKey === "averagePrice") {
        return ((a.averageUnitPrice ?? 0) - (b.averageUnitPrice ?? 0)) * dir;
      }
      if (sortKey === "lastPurchase") {
        const aDate = a.lastPurchase?.date ?? "";
        const bDate = b.lastPurchase?.date ?? "";
        return aDate.localeCompare(bDate) * dir;
      }
      return (movementRank(a) - movementRank(b)) * dir;
    });
    return list;
  }, [sortDir, sortKey, visibleItems]);

  const totalPages = Math.max(1, Math.ceil(sortedItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageItems = sortedItems.slice(pageStart, pageStart + pageSize);

  function toggleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === "name" ? "asc" : "desc");
    }
    setPage(1);
  }

  function renderSortIcon(key: SortKey) {
    if (sortKey !== key) {
      return <ArrowUpDown aria-hidden="true" className="size-3.5 opacity-50" />;
    }
    return sortDir === "asc" ? (
      <ArrowUp aria-hidden="true" className="size-3.5 text-foreground" />
    ) : (
      <ArrowDown aria-hidden="true" className="size-3.5 text-foreground" />
    );
  }

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-sm">
          <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Cari barang" placeholder="Cari nama barang" value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }} className="pl-9" />
        </div>
        <CatalogItemControls onAdded={() => { setSearch(""); setPage(1); }} />
      </div>
      {sortedItems.length > 0 && (
        <p aria-live="polite" className="mb-2.5 text-sm text-muted-foreground">
          Menampilkan {pageStart + 1}–{Math.min(pageStart + pageSize, sortedItems.length)} dari {sortedItems.length} barang
        </p>
      )}
      <div className="table-scroll max-h-[70vh] overflow-auto rounded-xl border bg-card">
        <table className="w-full min-w-[42rem] border-collapse text-left text-sm">
          <caption className="sr-only">Katalog barang usaha aktif</caption>
          <thead className="sticky top-0 z-30 border-b-2 border-border bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <tr className="divide-x divide-border/50">
              <th scope="col" className="w-10 px-2 py-2.5 text-center">No.</th>
              <th scope="col" className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => toggleSort("name")}
                  className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide hover:text-foreground"
                >
                  Barang {renderSortIcon("name")}
                </button>
              </th>
              <th scope="col" className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => toggleSort("averagePrice")}
                  className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide hover:text-foreground"
                >
                  Harga rata-rata {renderSortIcon("averagePrice")}
                </button>
              </th>
              <th scope="col" className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => toggleSort("lastPurchase")}
                  className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide hover:text-foreground"
                >
                  Pembelian terakhir {renderSortIcon("lastPurchase")}
                </button>
              </th>
              <th scope="col" className="px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => toggleSort("movement")}
                  className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide hover:text-foreground"
                >
                  Pergerakan {renderSortIcon("movement")}
                </button>
              </th>
              <th scope="col" className="px-3 py-2.5">Perubahan harga</th>
              <th scope="col" className="px-3 py-2.5">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {pageItems.map((item, index) => (
              <tr key={item.itemId} className="relative divide-x divide-border/40 even:bg-muted/25 hover:bg-muted/50 focus-within:bg-muted/50">
                <td className="w-10 px-2 py-2.5 text-center text-xs text-muted-foreground tabular-nums">{pageStart + index + 1}</td>
                <th scope="row" className="px-3 py-2.5 font-semibold">
                  {canOpenDetail ? <Link href={`/barang/${item.itemId}`}
                    className="after:absolute after:inset-0 hover:underline focus-visible:underline">
                    {item.name}
                  </Link> : item.name}
                  <div className="mt-0.5 text-xs font-normal text-muted-foreground">{unitLabel(item.baseUnit)}</div>
                </th>
                <td className="whitespace-nowrap px-3 py-2.5 font-medium tabular-nums">
                  {item.averageUnitPrice != null ? (
                    <span>
                      {formatRupiah(item.averageUnitPrice)}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        / {unitLabel(item.baseUnit)}
                      </span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                </td>
                <td className="px-3 py-2.5 tabular-nums">
                  {item.lastPurchase ? (
                    <>
                      <span className="whitespace-nowrap">{formatRupiah(item.lastPurchase.unitPrice)} / {item.lastPurchase.unit}</span>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {item.lastPurchase.supplierName} · {formatDate(item.lastPurchase.date)}
                      </div>
                    </>
                  ) : <span className="text-muted-foreground">Belum ada pembelian</span>}
                </td>
                <td className="px-3 py-2.5" title={describeMovement(item)}>
                  <div className="space-y-1.5">
                    <MovementBadge fsn={item.fsn} />
                    {item.speedflow.estCurrentStock !== null && (
                      <p className="text-xs text-muted-foreground tabular-nums">
                        Sisa ±{formatQuantity(item.speedflow.estCurrentStock, item.baseUnit)}
                        {item.speedflow.daysOnHand !== null &&
                          ` · cukup ±${formatDays(item.speedflow.daysOnHand)}`}
                      </p>
                    )}
                  </div>
                </td>
                <td className="px-3 py-2.5">{priceCells[item.itemId] ?? <span className="text-muted-foreground">-</span>}</td>
                <td className="px-3 py-2.5"><div className="relative z-10 w-fit"><CatalogItemControls item={item} /></div></td>
              </tr>
            ))}
            {!pageItems.length && (
              <tr><td colSpan={7} className="px-4 py-10 text-center text-muted-foreground">
                {items.length ? "Barang tidak ditemukan. Coba nama lain." : "Belum ada barang. Tambahkan barang atau simpan nota pembelian."}
              </td></tr>
            )}
          </tbody>
          {sortedItems.length > 0 && (
            <tfoot className="border-t-2 border-border bg-muted/50 text-xs font-semibold text-muted-foreground">
              <tr>
                <td colSpan={7} className="px-3 py-2.5">
                  Total katalog: {sortedItems.length} barang
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      {sortedItems.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
          <label className="inline-flex items-center gap-2">
            <span>Baris per halaman:</span>
            <select
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.currentTarget.value));
                setPage(1);
              }}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>{size}</option>
              ))}
            </select>
          </label>
          {totalPages > 1 && (
            <div className="flex items-center gap-2">
              <span>Halaman {safePage} dari {totalPages}</span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Sebelumnya
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Berikutnya
              </Button>
            </div>
          )}
        </div>
      )}
    </>
  );
}
