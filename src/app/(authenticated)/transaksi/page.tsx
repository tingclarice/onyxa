import Link from "next/link";
import { Plus, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getActiveBusinessTransactions, getMyScanDrafts } from "@/features/invoice-processing/ui/queries";
import { ReceiptTransactions } from "@/features/invoice-processing/ui/receipt-transactions";

export const instant = false;

export default async function TransaksiPage() {
  const [receipts, { drafts }] = await Promise.all([
    getActiveBusinessTransactions(),
    getMyScanDrafts().catch(() => ({ drafts: Promise.resolve([]), memberId: "" })),
  ]);

  const resolvedDrafts = (await drafts) ?? [];
  const draftCount = resolvedDrafts.length;

  return (
    <div className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 md:py-10 space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">Transaksi</h1>
          <p className="text-base text-muted-foreground">Catatan nota belanja untuk usaha aktif.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button asChild className="relative">
            <Link
              href="/scan"
              aria-label={draftCount > 0 ? `Scan nota, ${draftCount} draft nota` : undefined}
            >
              <ScanLine className="mr-2 h-4 w-4" aria-hidden="true" />
              Scan nota
              {draftCount > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -right-2 -top-2 flex h-5 min-w-5 items-center justify-center rounded-full bg-accent px-1.5 text-xs font-semibold tabular-nums text-accent-foreground ring-2 ring-background"
                >
                  {draftCount}
                </span>
              )}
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
