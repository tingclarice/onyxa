"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { ReceiptSupplier } from "../types/scan";
import { updateTransactionSupplierAction } from "./actions";
import { SupplierPicker } from "./review/supplier-picker";

export function TransactionSupplierEditor({
  receiptId,
  supplierName,
  suppliers,
}: {
  receiptId: string;
  supplierName: string;
  suppliers: ReceiptSupplier[];
}) {
  const router = useRouter();
  const [isEditing, setIsEditing] = useState(false);
  const [draftName, setDraftName] = useState(supplierName);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!isEditing) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="break-words text-2xl font-bold sm:text-3xl">
          {supplierName}
        </h1>
        <Button
          type="button"
          variant="outline"
          size="sm"
          aria-label="Edit pemasok"
          onClick={() => {
            setDraftName(supplierName);
            setError(null);
            setIsEditing(true);
          }}
        >
          <Pencil aria-hidden="true" className=" size-4" />
        </Button>
      </div>
    );
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = draftName.trim();
    if (!trimmed) {
      setError("Nama pemasok harus diisi.");
      return;
    }

    startTransition(async () => {
      const result = await updateTransactionSupplierAction({
        receiptId,
        supplierName: trimmed,
      });
      if (!result.ok) {
        setError(result.message);
        return;
      }
      toast.success("Nama pemasok diperbarui.");
      setIsEditing(false);
      router.refresh();
    });
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="space-y-4 rounded-xl border bg-card p-4"
    >
      <SupplierPicker
        value={draftName}
        suppliers={suppliers}
        error={error ?? undefined}
        onChange={(name) => {
          setDraftName(name);
          setError(null);
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={isPending}>
          {isPending ? "Menyimpan..." : "Simpan"}
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isPending}
          onClick={() => {
            setDraftName(supplierName);
            setError(null);
            setIsEditing(false);
          }}
        >
          Batal
        </Button>
      </div>
    </form>
  );
}
