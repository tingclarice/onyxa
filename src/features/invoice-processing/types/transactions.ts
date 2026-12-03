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

export interface ReceiptTransaction {
  id: string;
  supplierName: string;
  date: string;
  status: TransactionStatus;
  isPaid: boolean;
  total: number;
}

export interface TransactionDetail {
  supplierName: string;
  date: string;
  discount: number;
  total: number;
  subtotal: number;
  imageUrl: string | null;
  lines: {
    position: number;
    name: string;
    printedName?: string;
    quantity: number;
    unit: string;
    unitPrice: number;
    discount: number;
    lineTotal: number;
  }[];
}
