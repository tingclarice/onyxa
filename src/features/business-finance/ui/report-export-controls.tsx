"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Download, Mail } from "lucide-react";
import { Dialog } from "radix-ui";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DashboardPeriod } from "../types/finance";
import { exportReportCsvAction, sendReportEmailAction } from "./actions";

function triggerCsvDownload(filename: string, csv: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function ReportExportControls({
  period,
  businessName,
  defaultRecipientEmail,
}: {
  period: DashboardPeriod;
  businessName: string;
  defaultRecipientEmail: string;
}) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [error, setError] = useState("");
  const [exportPending, startExport] = useTransition();
  const [emailPending, startEmail] = useTransition();

  function handleExportCsv() {
    startExport(async () => {
      try {
        const result = await exportReportCsvAction({
          start: period.start,
          end: period.end,
        });
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        triggerCsvDownload(result.filename, result.csv);
        toast.success(`CSV berhasil diunduh (${result.filename}).`);
      } catch {
        toast.error("Gagal mengunduh file CSV. Coba lagi.");
      }
    });
  }

  function handleSendEmail(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError("");
    startEmail(async () => {
      try {
        const result = await sendReportEmailAction(form);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setDialogOpen(false);
        toast.success(`Laporan berhasil dikirim ke ${result.recipientEmail}.`);
      } catch {
        setError("Gagal mengirim email laporan. Coba lagi.");
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={exportPending || emailPending}
        onClick={handleExportCsv}
      >
        <Download aria-hidden="true" />
        {exportPending ? "Menyiapkan…" : "Export CSV"}
      </Button>

      <Dialog.Root
        open={dialogOpen}
        onOpenChange={(open) => {
          if (emailPending) return;
          setError("");
          setDialogOpen(open);
        }}
      >
        <Dialog.Trigger asChild>
          <Button type="button" variant="outline" size="sm" disabled={exportPending}>
            <Mail aria-hidden="true" />
            Kirim Email
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/40" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-auto rounded-2xl border bg-background p-6 shadow-lg">
            <Dialog.Title className="text-xl font-semibold">Kirim laporan ke email</Dialog.Title>
            <Dialog.Description className="mt-1 text-sm text-muted-foreground">
              Kirim ringkasan laporan {businessName} untuk arsip pribadi, akuntan, atau partner usaha.
            </Dialog.Description>

            <form
              key={`${period.start}-${period.end}-${dialogOpen}`}
              onSubmit={handleSendEmail}
              className="mt-5 space-y-4"
            >
              <label className="grid gap-1.5 text-sm font-medium">
                Email tujuan
                <Input
                  required
                  type="email"
                  name="recipientEmail"
                  maxLength={254}
                  defaultValue={defaultRecipientEmail}
                  placeholder="akuntan@contoh.com"
                />
                <span className="text-xs font-normal text-muted-foreground">
                  Penerima tidak perlu memiliki akun Onyxa.
                </span>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="grid gap-1.5 text-sm font-medium">
                  Tanggal awal
                  <Input required type="date" name="start" defaultValue={period.start} />
                </label>
                <label className="grid gap-1.5 text-sm font-medium">
                  Tanggal akhir
                  <Input required type="date" name="end" defaultValue={period.end} />
                </label>
              </div>

              <label className="grid gap-1.5 text-sm font-medium">
                Catatan (opsional)
                <textarea
                  name="note"
                  rows={3}
                  maxLength={500}
                  placeholder="Misal: Laporan keuangan bulan berjalan untuk rekonsiliasi pajak."
                  className="border-input placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 w-full rounded-md border bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:ring-[3px] disabled:cursor-not-allowed disabled:opacity-50"
                />
              </label>

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="includeCsv"
                  defaultChecked
                  className="size-4 accent-primary"
                />
                Lampirkan file CSV rincian transaksi
              </label>

              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-1">
                <Dialog.Close asChild>
                  <Button type="button" variant="outline" disabled={emailPending}>
                    Batal
                  </Button>
                </Dialog.Close>
                <Button type="submit" disabled={emailPending}>
                  {emailPending ? "Mengirim…" : "Kirim laporan"}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
