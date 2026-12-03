import { z } from "zod";

export const MAX_RECEIPT_IMAGE_BYTES = 8 * 1024 * 1024;
export const SUPPORTED_RECEIPT_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
] as const;
export type ReceiptImageMimeType =
  (typeof SUPPORTED_RECEIPT_IMAGE_TYPES)[number];

export const EXPENSE_CATEGORIES = ["COGS", "OPEX", "CAPEX"] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  COGS: "Bahan baku / HPP (COGS)",
  OPEX: "Operasional (OPEX)",
  CAPEX: "Aset / Peralatan (CAPEX)",
};

const nonNegativeMoney = (label: string) =>
  z.number().nonnegative(`${label} tidak boleh negatif.`)
    .multipleOf(0.01, "Gunakan maksimal dua angka desimal.").optional();

const discountAmount = nonNegativeMoney("Potongan");

export const ScanReceiptItemSchema = z.object({
  discount: discountAmount,
  raw_name: z.string({ error: "Nama barang harus diisi." }).min(1, {
    error: "Nama barang harus diisi.",
  }),
  qty: z
    .number({ error: "Jumlah harus berupa angka." })
    .nonnegative({ error: "Jumlah tidak boleh kurang dari 0." }),
  unit: z.string({ error: "Satuan harus diisi." }).min(1, {
    error: "Satuan harus diisi.",
  }),
  unit_price: z
    .number({ error: "Harga satuan harus berupa angka." })
    .nonnegative({ error: "Harga satuan tidak boleh kurang dari 0." }),
  line_total: z
    .number({ error: "Jumlah harga harus berupa angka." })
    .nonnegative({ error: "Jumlah harga tidak boleh kurang dari 0." }),
  confidence: z
    .number({ error: "Nilai keyakinan tidak valid." })
    .min(0, { error: "Nilai keyakinan tidak valid." })
    .max(1, { error: "Nilai keyakinan tidak valid." }),
  matched_item: z.string().nullable(),
  catalog_item_id: z.uuid().optional(),
  proposed_name: z.string().trim().min(1, "Isi nama barang katalog.").optional(),
  current_stock_before: z
    .number({ error: "Sisa stok harus berupa angka." })
    .nonnegative({ error: "Sisa stok tidak boleh kurang dari 0." })
    .nullable()
    .optional(),
  expense_category: z.enum(EXPENSE_CATEGORIES).nullable().optional(),
});

export const ScanReceiptSchema = z.object({
  receipt_number: z.string().trim().max(100, "Nomor nota maksimal 100 karakter.").optional(),
  discount: discountAmount,
  tax: nonNegativeMoney("Pajak"),
  shipping_fee: nonNegativeMoney("Biaya pengiriman"),
  service_fee: nonNegativeMoney("Biaya layanan"),
  notes: z.string().trim().max(500, "Catatan maksimal 500 karakter.").optional(),
  is_paid: z.boolean().optional(),
  supplier_name: z
    .string({ error: "Nama pemasok harus diisi." })
    .min(1, { error: "Nama pemasok harus diisi." }),
  date: z.union([z.iso.date(), z.literal("")], {
    error: "Tanggal nota belum benar.",
  }),
  due_date: z.union([z.iso.date(), z.literal("")], {
    error: "Tanggal jatuh tempo belum benar.",
  }).optional(),
  items: z
    .array(ScanReceiptItemSchema, { error: "Daftar barang belum benar." })
    .min(1, { error: "Tambahkan setidaknya satu barang." }),
  total: z
    .number({ error: "Total nota harus berupa angka." })
    .nonnegative({ error: "Total nota tidak boleh kurang dari 0." }),
  overall_confidence: z
    .number({ error: "Nilai keyakinan tidak valid." })
    .min(0, { error: "Nilai keyakinan tidak valid." })
    .max(1, { error: "Nilai keyakinan tidak valid." }),
});

export const ReviewedReceiptItemSchema = ScanReceiptItemSchema.extend({
  qty: z
    .number({ error: "Jumlah harus berupa angka." })
    .positive({ error: "Jumlah harus lebih dari 0." }),
});

const ReviewedReceiptSchema = ScanReceiptSchema.extend({
  date: z.iso.date({ error: "Tanggal nota belum benar." }),
  items: z
    .array(ReviewedReceiptItemSchema, {
      error: "Daftar barang belum benar.",
    })
    .min(1, { error: "Tambahkan setidaknya satu barang." }),
});

export const ExtractedReceiptSchema = ScanReceiptSchema.extend({
  items: ScanReceiptItemSchema.omit({ catalog_item_id: true, proposed_name: true }).extend({
    line_total_is_net: z.boolean().optional(),
    product_name: z.string().optional(),
    brand: z.string().optional(),
    package_size: z.number().nonnegative().optional(),
    package_unit: z.enum(["kg", "g", "liter", "ml", ""]).optional(),
  }).array().min(1),
});

export type ExtractedReceiptItem = z.infer<typeof ExtractedReceiptSchema>["items"][number];
export type ScanReceiptItem = z.infer<typeof ScanReceiptItemSchema>;
export type ScanReceipt = z.infer<typeof ScanReceiptSchema>;

export const ScanReceiptResultSchema = z.object({
  receipt: ScanReceiptSchema,
  imageUrl: z.url().optional(),
});

export type ScanReceiptResult = z.infer<typeof ScanReceiptResultSchema>;

export const StoredReceiptDraftSchema = ScanReceiptResultSchema.extend({
  draftId: z.uuid(),
  imageUrl: z.url(),
});
export type StoredReceiptDraft = z.infer<typeof StoredReceiptDraftSchema>;
export interface DraftOwner { businessId: string; memberId: string }
export interface ReceiptDraftSummary { id: string; name: string; imageUrl: string }
export class ReceiptDraftError extends Error {}

export type ScanReceiptErrorCode =
  | "unreadable_image"
  | "duplicate_receipt"
  | "upload_failed"
  | "scan_failed"
  | "review_storage_failed"
  | "cloudinary_not_configured"
  | "cloudinary_upload_failed"
  | "cloudinary_image_invalid"
  | "cloudinary_image_unavailable"
  | "gemini_not_configured"
  | "gemini_invalid_key"
  | "gemini_access_denied"
  | "gemini_model_unavailable"
  | "gemini_quota_exceeded"
  | "gemini_request_rejected"
  | "gemini_request_failed"
  | "invalid_model_output"
  | "file_too_large";

export interface ReceiptImage {
  readonly bytes: Uint8Array;
  readonly mimeType: ReceiptImageMimeType;
}

export interface ReceiptImageSource {
  load(imageUrl: string): Promise<ReceiptImage>;
}

export interface ReceiptExtractionProvider {
  extract(image: ReceiptImage, ref?: string, catalog?: ReceiptCatalogItem[]): Promise<unknown>;
}

export type ScanReceiptActionResult =
  | { ok: true; result: StoredReceiptDraft }
  | {
      ok: false;
      code: ScanReceiptErrorCode;
      message: string;
    };


export class ReceiptDiscountError extends Error {}

export class ScanReceiptError extends Error {
  constructor(
    message: string,
    readonly code: ScanReceiptErrorCode,
  ) {
    super(message);
    this.name = "ScanReceiptError";
  }
}

// ---- Saving a reviewed receipt ----

/** What the review screen sends when the user presses "Simpan". */
export const SaveReceiptInputSchema = z.object({
  receipt: ReviewedReceiptSchema,
  draftId: z.uuid().optional(),
  imageUrl: z.url().optional(),
});
export const ReceiptDraftReferenceSchema = SaveReceiptInputSchema.pick({ draftId: true });
export type SaveReceiptInput = z.infer<typeof SaveReceiptInputSchema>;

export type SaveReceiptResult =
  | { ok: true; receiptId: string; itemCount: number }
  | { ok: false; message: string };

/** The three units quantities are stored in, so purchases can be compared. */
export type BaseUnit = "KG" | "LITER" | "PCS";

/** One receipt line, ready to be stored. */
export interface ReceiptLineToSave {
  position: number;
  rawName: string;
  itemName: string;
  quantity: number;
  unit: string;
  unitPrice: number;
  lineTotal: number;
  discount: number;
  confidence: number;
  /** null when the unit cannot be converted to the item's base unit. */
  baseQuantity: number | null;
  baseUnit: BaseUnit | null;
  /** Physical shelf count observed immediately before adding this restock (in baseUnit). null = skipped. */
  currentStockBefore?: number | null;
  expenseCategory?: ExpenseCategory | null;
}

export interface ReceiptSupplier {
  id: string;
  name: string;
}

export interface ReceiptCatalogItem extends CatalogItem {
  aliases: string[];
}

/** A catalog item as the receipt-saving use case needs it. */
export interface CatalogItem {
  id: string;
  name: string;
  baseUnit: BaseUnit;
}
