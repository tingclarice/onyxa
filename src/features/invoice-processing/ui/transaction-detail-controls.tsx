"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteTransactionAction, updateTransactionAction } from "./actions";

interface TransactionDetailControlsProps {
  receiptId: string;
  subtitle?: ReactNode;
  initial: {
    supplierName: string;
    receiptNumber: string | null;
    date: string;
    dueDate: string | null;
    notes: string | null;
    isPaid: boolean;
  };
}

export function TransactionDetailControls({
  receiptId,
  subtitle,
  initial,
}: TransactionDetailControlsProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [pending, setPending] = useState(false);
  const [supplierName, setSupplierName] = useState(initial.supplierName);
  const [receiptNumber, setReceiptNumber] = useState(initial.receiptNumber ?? "");
  const [date, setDate] = useState(initial.date);
  const [dueDate, setDueDate] = useState(initial.dueDate ?? "");
  const [notes, setNotes] = useState(initial.notes ?? "");
  const [isPaid, setIsPaid] = useState(initial.isPaid);

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      const result = await updateTransactionAction(receiptId, {
        supplierName,
        receiptNumber,
        date,
        dueDate,
        notes,
        isPaid,
      });
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Data nota diperbarui.");
      setEditing(false);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleDelete() {
    setPending(true);
    try {
      const result = await deleteTransactionAction(receiptId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Nota berhasil dihapus.");
      router.push("/transaksi");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="break-words text-2xl font-bold sm:text-3xl">
          {initial.supplierName}
        </h1>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label={editing ? "Tutup edit" : "Edit nota"}
            title={editing ? "Tutup edit" : "Edit nota"}
            disabled={pending}
            onClick={() => {
              setEditing((prev) => !prev);
              setConfirmingDelete(false);
            }}
          >
            <Pencil aria-hidden="true" className="size-4" />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            aria-label="Hapus nota"
            title="Hapus nota"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
            disabled={pending}
            onClick={() => {
              setConfirmingDelete((prev) => !prev);
              setEditing(false);
            }}
          >
            <Trash2 aria-hidden="true" className="size-4" />
          </Button>
        </div>
      </div>

      {subtitle}

      {confirmingDelete && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm"
        >
          <p className="text-destructive">
            Yakin hapus nota ini? Data pembelian dan riwayat stok terkait akan dihapus permanen.
          </p>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setConfirmingDelete(false)}
            >
              Batal
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={pending}
              onClick={() => void handleDelete()}
            >
              {pending ? "Menghapus..." : "Ya, hapus"}
            </Button>
          </div>
        </div>
      )}

      {editing && (
        <form
          onSubmit={handleSave}
          className="space-y-4 rounded-xl border bg-card p-4 text-sm"
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1.5">
              <span className="font-medium">Nama pemasok</span>
              <Input
                required
                value={supplierName}
                onChange={(e) => setSupplierName(e.currentTarget.value)}
              />
            </label>
            <label className="space-y-1.5">
              <span className="font-medium">Nomor nota (opsional)</span>
              <Input
                value={receiptNumber}
                placeholder="Contoh: INV/2026/001"
                onChange={(e) => setReceiptNumber(e.currentTarget.value)}
              />
            </label>
            <label className="space-y-1.5">
              <span className="font-medium">Tanggal nota</span>
              <Input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.currentTarget.value)}
              />
            </label>
            <label className="space-y-1.5">
              <span className="font-medium">Jatuh tempo (opsional)</span>
              <Input
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.currentTarget.value)}
              />
            </label>
          </div>
          <label className="block space-y-1.5">
            <span className="font-medium">Catatan (opsional)</span>
            <Input
              value={notes}
              placeholder="Catatan tambahan..."
              onChange={(e) => setNotes(e.currentTarget.value)}
            />
          </label>
          <label className="flex cursor-pointer items-center gap-2 font-medium">
            <input
              type="checkbox"
              className="size-4 rounded border-input accent-primary"
              checked={isPaid}
              onChange={(e) => setIsPaid(e.currentTarget.checked)}
            />
            <span>Nota ini sudah dibayar (lunas)</span>
          </label>
          <div className="flex items-center justify-end gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setEditing(false)}
            >
              Batal
            </Button>
            <Button type="submit" size="sm" disabled={pending}>
              {pending ? "Menyimpan..." : "Simpan perubahan"}
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
