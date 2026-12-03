import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { z } from "zod";
import {
  getActiveBusinessTransaction,
  getActiveReceiptSuppliers,
} from "@/features/invoice-processing/ui/queries";
import { TransactionSupplierEditor } from "@/features/invoice-processing/ui/transaction-supplier-editor";
import { TransactionDetailControls } from "@/features/invoice-processing/ui/transaction-detail-controls";
import { EXPENSE_CATEGORY_LABELS } from "@/features/invoice-processing/types/scan";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatRupiah } from "@/lib/utils/format";

function formatAuditDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  }).format(date);
}

export const instant = false;

export default async function TransactionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [receipt, suppliers] = await Promise.all([
    getActiveBusinessTransaction(id),
    getActiveReceiptSuppliers(),
  ]);
  if (!receipt) notFound();

  return (
    <div className="mx-auto w-full max-w-5xl space-y-7 px-4 py-6 sm:px-6 md:py-10">
      <header className="space-y-3">
        <Link href="/transaksi" className="inline-flex min-h-11 items-center gap-2 text-muted-foreground hover:text-foreground">
          <ArrowLeft aria-hidden="true" className="size-4" /> Kembali ke transaksi
        </Link>
        <TransactionSupplierEditor
          receiptId={id}
          supplierName={receipt.supplierName}
          suppliers={suppliers}
        />
        <p className="text-muted-foreground">
          {formatDate(receipt.date)}
          {receipt.receiptNumber ? ` · No. ${receipt.receiptNumber}` : ""}
          {receipt.dueDate ? ` · Jatuh tempo ${formatDate(receipt.dueDate)}` : ""}
        </p>
        <TransactionDetailControls
          receiptId={id}
          initial={{
            supplierName: receipt.supplierName,
            receiptNumber: receipt.receiptNumber,
            date: receipt.date,
            dueDate: receipt.dueDate ?? null,
            notes: receipt.notes,
            isPaid: Boolean(receipt.paidAt),
          }}
        />
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-muted/30 px-4 py-2.5 text-xs text-muted-foreground">
          {receipt.createdByName && (
            <span>
              Dicatat oleh <strong className="text-foreground">{receipt.createdByName}</strong>
              {receipt.confirmedAt ? ` pada ${formatAuditDateTime(receipt.confirmedAt)} WIB` : ""}
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span>Status:</span>
            {receipt.paidAt ? (
              <Badge variant="success">
                Lunas · {formatAuditDateTime(receipt.paidAt)} WIB
              </Badge>
            ) : (
              <Badge variant="warning">Belum dibayar</Badge>
            )}
          </span>
        </div>
      </header>
      <section aria-labelledby="barang">
        <h2 id="barang" className="mb-3 text-lg font-semibold">Barang yang dibeli</h2>
        <div className="table-scroll max-h-[70vh] overflow-auto rounded-xl border bg-card">
          <table className="w-full border-collapse text-left text-sm tabular-nums">
            <thead className="sticky top-0 z-30 border-b-2 border-border bg-muted text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <tr className="divide-x divide-border/50">
                <th scope="col" className="w-10 px-2 py-2.5 text-center">No.</th>
                <th scope="col" className="px-3 py-2.5">Barang</th>
                <th scope="col" className="px-3 py-2.5">Jumlah</th>
                <th scope="col" className="px-3 py-2.5 text-right">Harga satuan</th>
                <th scope="col" className="px-3 py-2.5 text-right">Potongan barang</th>
                <th scope="col" className="px-3 py-2.5 text-right">Jumlah bersih</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border/70">
              {receipt.lines.map((line, index) => (
                <tr key={line.position} className="divide-x divide-border/40 even:bg-muted/25 hover:bg-muted/50">
                  <td className="w-10 px-2 py-2.5 text-center text-xs text-muted-foreground tabular-nums">{index + 1}</td>
                  <th scope="row" className="px-3 py-2.5 font-medium">
                    <div className="flex flex-wrap items-center gap-2">
                      <span>{line.name}</span>
                      {line.expenseCategory && (
                        <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-normal text-muted-foreground">
                          {EXPENSE_CATEGORY_LABELS[line.expenseCategory]}
                        </span>
                      )}
                    </div>
                    {line.printedName && line.printedName !== line.name && (
                      <div className="mt-0.5 text-xs font-normal text-muted-foreground">Di nota: {line.printedName}</div>
                    )}
                  </th>
                  <td className="whitespace-nowrap px-3 py-2.5">{line.quantity.toLocaleString("id-ID", { maximumFractionDigits: 6 })} {line.unit}</td>
                  <td className="px-3 py-2.5 text-right">{formatRupiah(line.unitPrice)}</td>
                  <td className="px-3 py-2.5 text-right">{formatRupiah(line.discount)}</td>
                  <td className="px-3 py-2.5 text-right font-medium">{formatRupiah(line.lineTotal)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-border bg-muted/50 font-semibold">
              <tr className="divide-x divide-border/50">
                <td colSpan={5} className="px-3 py-2.5 text-right text-xs uppercase tracking-wide text-muted-foreground">
                  Subtotal ({receipt.lines.length} barang)
                </td>
                <td className="px-3 py-2.5 text-right">{formatRupiah(receipt.subtotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <dl className="ml-auto mt-5 max-w-sm space-y-2 tabular-nums">
          <div className="flex justify-between gap-4"><dt>Subtotal barang</dt><dd>{formatRupiah(receipt.subtotal)}</dd></div>
          <div className="flex justify-between gap-4"><dt>Potongan seluruh nota</dt><dd>{formatRupiah(receipt.discount)}</dd></div>
          {receipt.tax > 0 && (
            <div className="flex justify-between gap-4"><dt>Pajak / PPN</dt><dd>{formatRupiah(receipt.tax)}</dd></div>
          )}
          {receipt.shippingFee > 0 && (
            <div className="flex justify-between gap-4"><dt>Biaya pengiriman</dt><dd>{formatRupiah(receipt.shippingFee)}</dd></div>
          )}
          {receipt.serviceFee > 0 && (
            <div className="flex justify-between gap-4"><dt>Biaya layanan / pemesanan</dt><dd>{formatRupiah(receipt.serviceFee)}</dd></div>
          )}
          <div className="flex justify-between gap-4 border-t pt-3 text-lg font-bold"><dt>Total bayar</dt><dd>{formatRupiah(receipt.total)}</dd></div>
        </dl>
        {receipt.notes && (
          <p className="mt-4 rounded-xl border bg-muted/30 px-4 py-3 text-sm text-muted-foreground">
            <span className="font-medium text-foreground">Catatan:</span> {receipt.notes}
          </p>
        )}
      </section>
      {receipt.imageUrl && (
        <section aria-labelledby="foto">
          <h2 id="foto" className="mb-3 text-lg font-semibold">Foto nota</h2>
          <a href={receipt.imageUrl} target="_blank" rel="noreferrer" aria-label="Buka foto nota ukuran penuh">
            <Image src={receipt.imageUrl} alt={`Foto nota dari ${receipt.supplierName}`} width={800} height={1000}
              unoptimized className="h-auto max-h-[75vh] max-w-full rounded-xl border object-contain" />
          </a>
        </section>
      )}
    </div>
  );
}
