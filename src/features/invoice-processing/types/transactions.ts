export type TransactionStatus = "needs-check" | "saved";

export class TransactionError extends Error {}

export type PayTransactionResult =
  | { ok: true }
  | { ok: false; message: string };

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
