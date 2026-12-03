"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Download, FileSpreadsheet, FileText, LoaderCircle, Mail } from "lucide-react";
import { Dialog, DropdownMenu } from "radix-ui";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { DashboardPeriod, ExportFormat } from "../types/finance";
import { exportReportFileAction, sendReportEmailAction } from "./actions";

function triggerBase64Download(filename: string, mimeType: string, base64: string) {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const blob = new Blob([bytes], { type: mimeType });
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
  const [exportingFormat, setExportingFormat] = useState<ExportFormat | null>(null);
  const [exportPending, startExport] = useTransition();
  const [emailPending, startEmail] = useTransition();

  function handleExport(format: ExportFormat) {
    setExportingFormat(format);
    startExport(async () => {
      try {
        const result = await exportReportFileAction({
          start: period.start,
          end: period.end,
          format,
        });
        if (!result.ok) {
          toast.error(result.message);
          return;
        }
        triggerBase64Download(result.filename, result.mimeType, result.base64);
        toast.success(
          `${format === "xlsx" ? "Excel" : "PDF"} berhasil diunduh (${result.filename}).`,
        );
      } catch {
        toast.error("Gagal mengunduh file laporan. Coba lagi.");
      } finally {
        setExportingFormat(null);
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

  const exportLabel = exportPending
    ? exportingFormat === "pdf"
      ? "Membuat PDF…"
      : "Membuat Excel…"
    : "Export";

  return (
    <>
      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            aria-label={exportLabel}
            title={exportLabel}
            disabled={exportPending || emailPending}
          >
            {exportPending ? (
              <LoaderCircle aria-hidden="true" className="animate-spin" />
            ) : (
              <Download aria-hidden="true" />
            )}
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="z-50 min-w-44 rounded-xl border bg-popover p-1 text-popover-foreground shadow-md"
          >
            <DropdownMenu.Item
              onSelect={() => handleExport("xlsx")}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none hover:bg-muted focus:bg-muted"
            >
              <FileSpreadsheet aria-hidden="true" className="size-4 text-emerald-600" />
              <span>Export Excel (.xlsx)</span>
            </DropdownMenu.Item>
            <DropdownMenu.Item
              onSelect={() => handleExport("pdf")}
              className="flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-sm outline-none hover:bg-muted focus:bg-muted"
            >
              <FileText aria-hidden="true" className="size-4 text-rose-600" />
              <span>Export PDF (.pdf)</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      <Dialog.Root
        open={dialogOpen}
        onOpenChange={(open) => {
          if (emailPending) return;
          setError("");
          setDialogOpen(open);
        }}
      >
        <Dialog.Trigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            aria-label="Kirim Email"
            title="Kirim Email"
            disabled={exportPending}
          >
            <Mail aria-hidden="true" />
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
                Lampiran file laporan
                <select
                  name="attachmentFormat"
                  defaultValue="xlsx"
                  className="border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-9 w-full rounded-md border px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px]"
                >
                  <option value="xlsx">Excel (.xlsx) — Multi-sheet lengkap</option>
                  <option value="pdf">PDF (.pdf) — Dokumen siap cetak</option>
                  <option value="none">Tanpa lampiran file (ringkasan email saja)</option>
                </select>
              </label>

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
    </>
  );
}
