import Link from "next/link";
import { Plus, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  getActiveBusinessTransactions,
  getMyScanDrafts,
} from "@/features/invoice-processing/server";
import { ReceiptTransactions } from "@/features/invoice-processing/ui/receipt-transactions";

export const instant = false;

export default async function TransaksiPage() {
  const [receipts, { drafts }] = await Promise.all([
    getActiveBusinessTransactions(),
    getMyScanDrafts().catch(() => ({ drafts: Promise.resolve([]), memberId: "" })),
  ]);

  const resolvedDrafts = (await drafts) ?? [];

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 md:py-10 space-y-6">
      {resolvedDrafts.length > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ScanLine className="size-5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">
                Ada {resolvedDrafts.length} draft nota yang belum selesai ditinjau
              </p>
              <p className="text-xs text-muted-foreground">
                Lanjutkan proses review untuk mencatat nota ke dalam transaksi.
              </p>
            </div>
          </div>
          <Button asChild size="sm" variant="default" className="shrink-0">
            <Link href="/scan">Lanjutkan review</Link>
          </Button>
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Transaksi</h1>
          <p className="text-base text-muted-foreground">Catatan nota belanja untuk usaha aktif.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href="/scan">
              <ScanLine className="mr-2 h-4 w-4" aria-hidden="true" />
              Scan nota
            </Link>
          </Button>
          <Button asChild variant="outline">
            <Link href="/scan/review?mode=manual">
              <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
              Tambah transaksi
            </Link>
          </Button>
        </div>
      </header>
      <ReceiptTransactions receipts={receipts} />
    </div>
  );
}
