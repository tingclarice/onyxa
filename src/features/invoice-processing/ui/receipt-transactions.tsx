"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  CalendarDays,
  Check,
  Clock,
  FileText,
  Search,
} from "lucide-react";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { payTransactionAction } from "./actions";
import type { ReceiptTransaction, TransactionStatus } from "../types/transactions";
import { formatDate, formatRupiah } from "@/lib/utils/format";

type StatusFilter = "all" | TransactionStatus | "unpaid" | "overdue" | "paid";
type SortKey = "date" | "supplierName" | "isPaid" | "total";
type SortDir = "asc" | "desc";
const PAGE_SIZE_OPTIONS = [10, 25, 50] as const;

function getTodayJakarta(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function isReceiptOverdue(transaction: ReceiptTransaction, today: string): boolean {
  return !transaction.isPaid && Boolean(transaction.dueDate && transaction.dueDate < today);
}

const statusOptions: {
  value: StatusFilter;
  label: string;
}[] = [
    { value: "all", label: "Semua status" },
    { value: "unpaid", label: "Belum dibayar" },
    { value: "overdue", label: "Terlambat / Jatuh tempo" },
    { value: "paid", label: "Sudah dibayar" },
    { value: "needs-check", label: "Perlu dicek" },
  ];
const noTransactions: ReceiptTransaction[] = [];

export function ReceiptTransactions({ receipts }: { receipts: ReceiptTransaction[] | null }) {
  const router = useRouter();
  const [supplierFilter, setSupplierFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [bulkPending, setBulkPending] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, true>>({});
  const [optimisticPaidIds, setOptimisticPaidIds] = useState<Record<string, true>>({});
  const [actionError, setActionError] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [pageSize, setPageSize] = useState<number>(25);
  const [page, setPage] = useState<number>(1);
  const today = useMemo(() => getTodayJakarta(), []);
  const transactions = useMemo(
    () => (receipts ?? noTransactions).map((item) => (
      optimisticPaidIds[item.id] ? { ...item, isPaid: true } : item
    )),
    [optimisticPaidIds, receipts],
  );
  const payableSummary = useMemo(() => {
    let unpaidTotal = 0;
    let unpaidCount = 0;
    let overdueTotal = 0;
    let overdueCount = 0;
    let paidTotal = 0;
    let paidCount = 0;
    for (const item of transactions) {
      if (item.isPaid) {
        paidTotal += Math.round(item.total * 100);
        paidCount += 1;
      } else {
        unpaidTotal += Math.round(item.total * 100);
        unpaidCount += 1;
        if (isReceiptOverdue(item, today)) {
          overdueTotal += Math.round(item.total * 100);
          overdueCount += 1;
        }
      }
    }
    return {
      unpaidTotal: unpaidTotal / 100,
      unpaidCount,
      overdueTotal: overdueTotal / 100,
      overdueCount,
      paidTotal: paidTotal / 100,
      paidCount,
    };
  }, [today, transactions]);
  const filteredTransactions = useMemo(() => {
    const normalizedSupplier = supplierFilter.trim().toLocaleLowerCase("id-ID");

    return transactions.filter((transaction) => {
      const matchesSupplier =
        !normalizedSupplier ||
        transaction.supplierName
          .toLocaleLowerCase("id-ID")
          .includes(normalizedSupplier) ||
        Boolean(
          transaction.receiptNumber
            ?.toLocaleLowerCase("id-ID")
            .includes(normalizedSupplier),
        );
      const matchesStart = !startDate || transaction.date >= startDate;
      const matchesEnd = !endDate || transaction.date <= endDate;
      const matchesStatus =
        statusFilter === "all" ||
        (statusFilter === "unpaid" && !transaction.isPaid) ||
        (statusFilter === "overdue" && isReceiptOverdue(transaction, today)) ||
        (statusFilter === "paid" && transaction.isPaid) ||
        (statusFilter === "needs-check" && transaction.status === "needs-check");
      return matchesSupplier && matchesStart && matchesEnd && matchesStatus;
    });
  }, [endDate, startDate, statusFilter, supplierFilter, today, transactions]);

  const sortedTransactions = useMemo(() => {
    const list = [...filteredTransactions];
    const dir = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => {
      if (sortKey === "date") return a.date.localeCompare(b.date) * dir;
      if (sortKey === "supplierName") {
        return a.supplierName.localeCompare(b.supplierName, "id-ID") * dir;
      }
      if (sortKey === "isPaid") return (Number(a.isPaid) - Number(b.isPaid)) * dir;
      return (a.total - b.total) * dir;
    });
    return list;
  }, [filteredTransactions, sortDir, sortKey]);

  const totalPages = Math.max(1, Math.ceil(sortedTransactions.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageStart = (safePage - 1) * pageSize;
  const pageTransactions = sortedTransactions.slice(pageStart, pageStart + pageSize);

  const filteredTotal = useMemo(
    () =>
      filteredTransactions.reduce(
        (sum, item) => sum + Math.round(item.total * 100),
        0,
      ) / 100,
    [filteredTransactions],
  );
  const unpaidCount = useMemo(
    () => filteredTransactions.filter((item) => !item.isPaid).length,
    [filteredTransactions],
  );

  const pageUnpaidIds = pageTransactions
    .filter((item) => !item.isPaid)
    .map((item) => item.id);
  const selectedUnpaidIds = useMemo(
    () =>
      filteredTransactions
        .filter((item) => !item.isPaid && selectedIds[item.id])
        .map((item) => item.id),
    [filteredTransactions, selectedIds],
  );
  const allPageUnpaidSelected =
    pageUnpaidIds.length > 0 && pageUnpaidIds.every((id) => Boolean(selectedIds[id]));

  function toggleSort(nextKey: SortKey) {
    if (sortKey === nextKey) {
      setSortDir((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(nextKey);
      setSortDir(nextKey === "supplierName" ? "asc" : "desc");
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

  function toggleSelectRow(id: string) {
    setSelectedIds((prev) => {
      if (prev[id]) {
        const next = { ...prev };
        delete next[id];
        return next;
      }
      return { ...prev, [id]: true };
    });
  }

  function toggleSelectPage() {
    setSelectedIds((prev) => {
      const next = { ...prev };
      if (allPageUnpaidSelected) {
        for (const id of pageUnpaidIds) delete next[id];
      } else {
        for (const id of pageUnpaidIds) next[id] = true;
      }
      return next;
    });
  }

  async function handlePay(id: string) {
    setActionError(null);
    setPendingId(id);
    try {
      const result = await payTransactionAction(id);
      if (!result.ok) {
        setActionError(result.message);
        return;
      }
      setOptimisticPaidIds((prev) => ({ ...prev, [id]: true }));
      setSelectedIds((prev) => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      router.refresh();
    } catch {
      setActionError("Status pembayaran belum bisa diperbarui. Coba lagi.");
    } finally {
      setPendingId(null);
    }
  }

  async function handleBulkPay() {
    if (selectedUnpaidIds.length === 0) return;
    setActionError(null);
    setBulkPending(true);
    try {
      const succeeded: string[] = [];
      let failedMessage: string | null = null;
      for (const id of selectedUnpaidIds) {
        const result = await payTransactionAction(id);
        if (result.ok) {
          succeeded.push(id);
        } else {
          failedMessage ??= result.message;
        }
      }
      if (succeeded.length > 0) {
        setOptimisticPaidIds((prev) => {
          const next = { ...prev };
          for (const id of succeeded) next[id] = true;
          return next;
        });
        setSelectedIds((prev) => {
          const next = { ...prev };
          for (const id of succeeded) delete next[id];
          return next;
        });
        router.refresh();
      }
      if (failedMessage) setActionError(failedMessage);
    } catch {
      setActionError("Sebagian status pembayaran belum bisa diperbarui. Coba lagi.");
    } finally {
      setBulkPending(false);
    }
  }

  function resetFilters() {
    setSupplierFilter("");
    setStartDate("");
    setEndDate("");
    setStatusFilter("all");
    setPage(1);
  }

  return (
    <>
      {transactions.length > 0 && (
        <dl
          aria-label="Ringkasan hutang usaha"
          className="mb-5 grid gap-3 sm:grid-cols-3"
        >
          <div className="rounded-xl border bg-card p-4">
            <dt className="text-xs font-medium text-muted-foreground">
              Hutang belum dibayar
            </dt>
            <dd className="mt-1.5 text-xl font-bold tabular-nums">
              {formatRupiah(payableSummary.unpaidTotal)}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              {payableSummary.unpaidCount} nota belum lunas
            </dd>
          </div>
          <div
            className={`rounded-xl border p-4 ${
              payableSummary.overdueCount > 0
                ? "border-destructive/40 bg-destructive/5"
                : "bg-card"
            }`}
          >
            <dt className="text-xs font-medium text-muted-foreground">
              Jatuh tempo / terlambat
            </dt>
            <dd
              className={`mt-1.5 text-xl font-bold tabular-nums ${
                payableSummary.overdueCount > 0 ? "text-destructive" : ""
              }`}
            >
              {formatRupiah(payableSummary.overdueTotal)}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              {payableSummary.overdueCount > 0
                ? `${payableSummary.overdueCount} nota lewat jatuh tempo`
                : "Tidak ada tagihan terlambat"}
            </dd>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <dt className="text-xs font-medium text-muted-foreground">
              Sudah dilunasi
            </dt>
            <dd className="mt-1.5 text-xl font-bold text-emerald-700 tabular-nums dark:text-emerald-400">
              {formatRupiah(payableSummary.paidTotal)}
            </dd>
            <dd className="mt-0.5 text-xs text-muted-foreground">
              {payableSummary.paidCount} nota lunas
            </dd>
          </div>
        </dl>
      )}
      <section
        aria-label="Filter transaksi"
        className="mb-6 grid gap-4 rounded-2xl border bg-card p-4 sm:grid-cols-2 lg:grid-cols-4"
      >
        <div className="min-w-0 space-y-2">
          <label htmlFor="supplier-filter" className="text-base font-medium">
            Pemasok
          </label>
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="supplier-filter"
              value={supplierFilter}
              onChange={(event) => setSupplierFilter(event.currentTarget.value)}
              placeholder="Cari nama pemasok"
              className="pl-9"
            />
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <label htmlFor="start-date" className="text-base font-medium">
            Dari tanggal
          </label>
          <div className="relative">
            <CalendarDays
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="start-date"
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(event) => setStartDate(event.currentTarget.value)}
              className="pl-9"
            />
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <label htmlFor="end-date" className="text-base font-medium">
            Sampai tanggal
          </label>
          <div className="relative">
            <CalendarDays
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              id="end-date"
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(event) => setEndDate(event.currentTarget.value)}
              className="pl-9"
            />
          </div>
        </div>

        <div className="min-w-0 space-y-2">
          <label htmlFor="status-filter" className="text-base font-medium">
            Status
          </label>
          <select
            id="status-filter"
            value={statusFilter}
            onChange={(event) => {
              const selectedOption = statusOptions.find(
                (option) => option.value === event.currentTarget.value,
              );
              setStatusFilter(selectedOption?.value ?? "all");
            }}
            className="h-12 w-full rounded-md border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {statusOptions.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>
      </section>

      {receipts === null ? (
        <section
          role="alert"
          className="flex flex-col items-center gap-4 rounded-2xl border border-dashed px-5 py-10 text-center"
        >
          <p className="text-base text-muted-foreground">
            Nota belum bisa dimuat. Periksa koneksi lalu coba lagi.
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => router.refresh()}
          >
            Coba lagi
          </Button>
        </section>
      ) : filteredTransactions.length === 0 ? (
        <section className="flex flex-col items-center gap-3 rounded-2xl border border-dashed px-5 py-10 text-center">
          <FileText
            aria-hidden="true"
            className="size-9 text-muted-foreground"
          />
          {transactions.length > 0 ? (
            <>
              <h2 className="text-lg font-semibold">
                Tidak ada transaksi yang sesuai dengan filter
              </h2>
              <p className="max-w-md text-base text-muted-foreground">
                Coba ubah kata kunci pencarian, rentang tanggal, atau status
                filter Anda.
              </p>
              <Button
                type="button"
                variant="outline"
                className="mt-2"
                onClick={resetFilters}
              >
                Hapus filter
              </Button>
            </>
          ) : (
            <>
              <h2 className="text-lg font-semibold">
                Belum ada nota. Yuk, unggah yang pertama!
              </h2>
              <p className="max-w-md text-base text-muted-foreground">
                Nota yang Anda unggah akan tersimpan di sini supaya mudah dicari
                lagi.
              </p>
              <Button asChild className="mt-2">
                <Link href="/scan">Unggah nota</Link>
              </Button>
            </>
          )}
        </section>
      ) : (
        <section aria-label="Daftar transaksi" className="space-y-3">
          {actionError ? (
            <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive">
              {actionError}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p aria-live="polite" className="text-sm text-muted-foreground">
              Menampilkan {pageStart + 1}–{Math.min(pageStart + pageSize, sortedTransactions.length)} dari {sortedTransactions.length} nota
              {unpaidCount > 0 ? ` · ${unpaidCount} belum dibayar` : ""}
            </p>
            {selectedUnpaidIds.length > 0 && (
              <div className="flex items-center gap-2 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-sm">
                <span className="font-medium">{selectedUnpaidIds.length} nota dipilih</span>
                <Button
                  type="button"
                  size="sm"
                  disabled={bulkPending}
                  onClick={() => void handleBulkPay()}
                >
                  {bulkPending ? "Menyimpan..." : `Tandai Lunas (${selectedUnpaidIds.length})`}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={bulkPending}
                  onClick={() => setSelectedIds({})}
                >
                  Batal
                </Button>
              </div>
            )}
          </div>
          <div className="table-scroll max-h-[70vh] overflow-auto rounded-xl border bg-card">
            <table className="w-full border-collapse text-left text-sm">
              <caption className="sr-only">Nota pembelian untuk bisnis aktif</caption>
              <thead className="sticky top-0 z-30 border-b-2 border-border bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr className="divide-x divide-border/50">
                  <th scope="col" className="w-10 px-2 py-2.5 text-center">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua nota belum dibayar di halaman ini"
                      className="size-4 cursor-pointer rounded border-input accent-primary align-middle"
                      disabled={pageUnpaidIds.length === 0 || bulkPending}
                      checked={allPageUnpaidSelected}
                      onChange={toggleSelectPage}
                    />
                  </th>
                  <th scope="col" className="w-10 px-2 py-2.5 text-center">No.</th>
                  <th scope="col" className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSort("date")}
                      className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide hover:text-foreground"
                    >
                      Tanggal {renderSortIcon("date")}
                    </button>
                  </th>
                  <th scope="col" className="px-3 py-2.5">No. Nota</th>
                  <th scope="col" className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSort("supplierName")}
                      className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide hover:text-foreground"
                    >
                      Pemasok {renderSortIcon("supplierName")}
                    </button>
                  </th>
                  <th scope="col" className="px-3 py-2.5">
                    <button
                      type="button"
                      onClick={() => toggleSort("isPaid")}
                      className="inline-flex items-center gap-1 font-semibold uppercase tracking-wide hover:text-foreground"
                    >
                      Status {renderSortIcon("isPaid")}
                    </button>
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort("total")}
                      className="ml-auto inline-flex items-center gap-1 font-semibold uppercase tracking-wide hover:text-foreground"
                    >
                      Total bayar {renderSortIcon("total")}
                    </button>
                  </th>
                  <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70">
                {pageTransactions.map((transaction, index) => (
                  <tr
                    key={transaction.id}
                    className="relative divide-x divide-border/40 even:bg-muted/25 hover:bg-muted/50 focus-within:bg-muted/50"
                  >
                    <td className="w-10 px-2 py-2.5 text-center">
                      {!transaction.isPaid ? (
                        <input
                          type="checkbox"
                          aria-label={`Pilih nota ${transaction.supplierName}`}
                          className="relative z-10 size-4 cursor-pointer rounded border-input accent-primary align-middle"
                          disabled={bulkPending}
                          checked={Boolean(selectedIds[transaction.id])}
                          onChange={() => toggleSelectRow(transaction.id)}
                        />
                      ) : (
                        <span className="text-xs text-muted-foreground/40">—</span>
                      )}
                    </td>
                    <td className="w-10 px-2 py-2.5 text-center text-xs text-muted-foreground tabular-nums">
                      {pageStart + index + 1}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-muted-foreground">
                      {formatDate(transaction.date)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-muted-foreground">
                      {transaction.receiptNumber || "—"}
                    </td>
                    <td className="break-words px-3 py-2.5">
                      <Link href={`/transaksi/${transaction.id}`}
                        className="font-medium underline-offset-4 after:absolute after:inset-0 hover:underline focus-visible:underline">
                        {transaction.supplierName}
                        <span className="sr-only">, {formatDate(transaction.date)}, {formatRupiah(transaction.total)}</span>
                      </Link>
                      {transaction.status === "needs-check" && <div className="mt-1"><StatusBadge status="needs-check" /></div>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5">
                      <div className="flex flex-col items-start gap-1">
                        {transaction.isPaid ? (
                          <Badge variant="success">
                            <Check aria-hidden="true" />
                            Sudah dibayar
                          </Badge>
                        ) : isReceiptOverdue(transaction, today) ? (
                          <Badge
                            variant="outline"
                            className="border-destructive/40 bg-destructive/10 text-destructive"
                          >
                            <Clock aria-hidden="true" />
                            Terlambat
                          </Badge>
                        ) : (
                          <Badge variant="warning">
                            <Clock aria-hidden="true" />
                            Belum dibayar
                          </Badge>
                        )}
                        {!transaction.isPaid && transaction.dueDate && (
                          <span
                            className={`text-[11px] tabular-nums ${
                              isReceiptOverdue(transaction, today)
                                ? "font-medium text-destructive"
                                : "text-muted-foreground"
                            }`}
                          >
                            Tempo: {formatDate(transaction.dueDate)}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums">
                      {formatRupiah(transaction.total)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      {transaction.isPaid ? (
                        <span className="text-xs text-muted-foreground">Lunas</span>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="relative z-10 h-7 px-2.5 text-xs"
                          disabled={pendingId === transaction.id || bulkPending}
                          onClick={() => void handlePay(transaction.id)}
                        >
                          {pendingId === transaction.id ? "Menyimpan..." : "Bayar"}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-border bg-muted/50 font-semibold">
                <tr className="divide-x divide-border/50">
                  <td colSpan={6} className="px-3 py-2.5 text-right text-xs uppercase tracking-wide text-muted-foreground">
                    Total ({filteredTransactions.length} nota)
                  </td>
                  <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                    {formatRupiah(filteredTotal)}
                  </td>
                  <td className="px-3 py-2.5" />
                </tr>
              </tfoot>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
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
        </section>
      )}
    </>
  );
}
