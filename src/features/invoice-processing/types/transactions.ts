import { z } from "zod";

export type TransactionStatus = "needs-check" | "saved";

export class TransactionError extends Error {}

export type PayTransactionResult =
  | { ok: true }
  | { ok: false; message: string };

export const UpdateTransactionSupplierInputSchema = z.object({
  receiptId: z.uuid({ error: "ID nota tidak valid." }),
  supplierName: z
    .string({ error: "Nama pemasok harus diisi." })
    .trim()
    .min(1, { error: "Nama pemasok harus diisi." })
    .max(200, { error: "Nama pemasok terlalu panjang." }),
});

export type UpdateTransactionSupplierResult =
  | { ok: true; supplierName: string }
  | { ok: false; message: string };

export const UpdateTransactionInputSchema = z.object({
  supplierName: z.string().trim().min(1, "Nama pemasok harus diisi.").max(160),
  receiptNumber: z.string().trim().max(100, "Nomor nota maksimal 100 karakter.").optional(),
  date: z.iso.date({ error: "Tanggal nota belum benar." }),
  dueDate: z.union([z.iso.date(), z.literal("")]).optional(),
  notes: z.string().trim().max(500, "Catatan maksimal 500 karakter.").optional(),
  isPaid: z.boolean(),
});

export type UpdateTransactionInput = z.infer<typeof UpdateTransactionInputSchema>;

export interface ReceiptTransaction {
  id: string;
  receiptNumber?: string | null;
  supplierName: string;
  date: string;
  dueDate?: string | null;
  status: TransactionStatus;
  isPaid: boolean;
  total: number;
}

export interface TransactionDetail {
  supplierName: string;
  receiptNumber: string | null;
  date: string;
  dueDate?: string | null;
  discount: number;
  tax: number;
  shippingFee: number;
  serviceFee: number;
  notes: string | null;
  total: number;
  subtotal: number;
  imageUrl: string | null;
  createdByName?: string | null;
  confirmedAt?: string | null;
  paidAt?: string | null;
  lines: {
    position: number;
    name: string;
    printedName?: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    discount: number;
    lineTotal: number;
    expenseCategory?: "COGS" | "OPEX" | "CAPEX" | null;
  }[];
}
