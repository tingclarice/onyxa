import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReceiptScanner } from "@/features/invoice-processing/ui/receipt-scanner";

import { getMyScanDrafts } from "@/features/invoice-processing/ui/queries";

export const instant = false;

export default async function ScanPage() {
  const { drafts, memberId } = await getMyScanDrafts();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 md:py-10 space-y-6">
      <div>
        <Button
          asChild
          variant="ghost"
          size="sm"
          className="-ml-2 mb-3 text-muted-foreground hover:text-foreground"
        >
          <Link href="/transaksi">
            <ArrowLeft className="mr-1.5 size-4" aria-hidden="true" />
            Kembali ke Transaksi
          </Link>
        </Button>
        <header className="space-y-2">
          <h1 className="text-2xl font-bold tracking-tight md:text-3xl">
            Scan nota belanja
          </h1>
          <p className="text-sm text-muted-foreground">
            Onyxa akan membaca isi foto nota secara otomatis agar Anda tinggal
            memeriksa dan menyimpannya.
          </p>
        </header>
      </div>

      <ReceiptScanner key={memberId} drafts={drafts} />
    </div>
  );
}
