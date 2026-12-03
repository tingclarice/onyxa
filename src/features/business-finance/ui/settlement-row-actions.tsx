"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { deleteSettlementAction, updateSettlementAction } from "./actions";

interface SettlementRowActionsProps {
  id: string;
  date: string;
  cash: number;
  qris: number;
  today: string;
}

export function SettlementRowActions({
  id,
  date,
  cash,
  qris,
  today,
}: SettlementRowActionsProps) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [pending, setPending] = useState(false);
  const [draftDate, setDraftDate] = useState(date);
  const [draftCash, setDraftCash] = useState(String(cash));
  const [draftQris, setDraftQris] = useState(String(qris));

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    try {
      const form = new FormData();
      form.set("id", id);
      form.set("date", draftDate);
      form.set("cash", draftCash || "0");
      form.set("qris", draftQris || "0");
      const result = await updateSettlementAction(form);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Setoran diperbarui.");
      setEditing(false);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  async function handleDelete() {
    setPending(true);
    try {
      const result = await deleteSettlementAction(id);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      toast.success("Setoran dihapus.");
      setConfirmDelete(false);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  if (confirmDelete) {
    return (
      <div className="inline-flex items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="destructive"
          className="h-7 px-2 text-xs"
          disabled={pending}
          onClick={() => void handleDelete()}
        >
          {pending ? "..." : "Hapus"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-7 px-2 text-xs"
          disabled={pending}
          onClick={() => setConfirmDelete(false)}
        >
          Batal
        </Button>
      </div>
    );
  }

  return (
    <>
      <div className="inline-flex items-center gap-1">
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7"
          aria-label="Edit setoran"
          onClick={() => setEditing(true)}
        >
          <Pencil aria-hidden="true" className="size-3.5" />
        </Button>
        <Button
          type="button"
          size="icon"
          variant="ghost"
          className="size-7 text-destructive hover:bg-destructive/10 hover:text-destructive"
          aria-label="Hapus setoran"
          onClick={() => setConfirmDelete(true)}
        >
          <Trash2 aria-hidden="true" className="size-3.5" />
        </Button>
      </div>

      {editing && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Edit setoran"
          className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 text-left"
        >
          <form
            onSubmit={handleSave}
            className="w-full max-w-md space-y-4 rounded-2xl border bg-card p-6 shadow-xl"
          >
            <h2 className="text-lg font-semibold">Edit setoran pemasukan</h2>
            <label className="grid gap-1.5 text-sm font-medium">
              Tanggal
              <Input
                type="date"
                required
                max={today}
                value={draftDate}
                onChange={(e) => setDraftDate(e.currentTarget.value)}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              Tunai (Rp)
              <Input
                type="number"
                min="0"
                step="0.01"
                value={draftCash}
                onChange={(e) => setDraftCash(e.currentTarget.value)}
              />
            </label>
            <label className="grid gap-1.5 text-sm font-medium">
              QRIS (Rp)
              <Input
                type="number"
                min="0"
                step="0.01"
                value={draftQris}
                onChange={(e) => setDraftQris(e.currentTarget.value)}
              />
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => setEditing(false)}
              >
                Batal
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? "Menyimpan..." : "Simpan"}
              </Button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
