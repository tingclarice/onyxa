"use client";

import { useId } from "react";
import { Input } from "@/components/ui/input";
import { InfoTooltip } from "@/components/ui/info-tooltip";
import { cn } from "@/lib/utils";
import { AmountOrPercentInput } from "./amount-or-percent-input";
import { CatalogItemPicker } from "./catalog-item-picker";
import { CurrencyInput } from "./currency-input";
import {
  calculateNetLineTotal,
  type ReceiptItemFieldErrors,
} from "../../core/receipt-review-rules";
import { convertToBaseUnit } from "../../core/receipt-line-rules";
import { formatRupiah } from "@/lib/utils/format";
import {
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategory,
  type ReceiptCatalogItem,
  type ScanReceiptItem,
} from "../../types/scan";

type ReceiptItemRowProps = {
  item: ScanReceiptItem;
  catalog: ReceiptCatalogItem[];
  onChange: (item: ScanReceiptItem) => void;
  errors?: ReceiptItemFieldErrors;
  className?: string;
};

function ReceiptItemRow({
  item,
  catalog,
  onChange,
  errors,
  className,
}: ReceiptItemRowProps) {
  const rowId = useId();
  const matchedCatalogItem = item.catalog_item_id
    ? catalog.find((entry) => entry.id === item.catalog_item_id)
    : undefined;
  const stockUnitHint = matchedCatalogItem
    ? matchedCatalogItem.baseUnit.toLowerCase()
    : convertToBaseUnit(1, item.unit).baseUnit.toLowerCase();

  return (
    <div className={cn("min-w-0 space-y-2.5", className)}>
      {/* Row 1: Nama barang + Jumlah + Satuan */}
      <div className="grid min-w-0 grid-cols-2 items-end gap-2.5 sm:grid-cols-12">
        <div className="col-span-2 min-w-0 sm:col-span-6">
          <CatalogItemPicker
            id={`${rowId}-name`}
            item={item}
            catalog={catalog}
            error={errors?.raw_name}
            onChange={onChange}
          />
        </div>
        <div className="min-w-0 space-y-1.5 sm:col-span-3">
          <label
            htmlFor={`${rowId}-qty`}
            className="block text-sm font-medium"
          >
            Jumlah
          </label>
          <Input
            id={`${rowId}-qty`}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            aria-invalid={Boolean(errors?.qty) || undefined}
            value={Number.isFinite(item.qty) ? item.qty : ""}
            onChange={(event) => {
              const raw = event.currentTarget.value;
              onChange({
                ...item,
                qty: raw === "" ? 0 : Number(raw),
              });
            }}
          />
          {errors?.qty && (
            <p className="text-xs font-medium text-destructive">{errors.qty}</p>
          )}
        </div>
        <div className="min-w-0 space-y-1.5 sm:col-span-3">
          <label
            htmlFor={`${rowId}-unit`}
            className="block text-sm font-medium"
          >
            Satuan
          </label>
          <Input
            id={`${rowId}-unit`}
            value={item.unit}
            aria-invalid={Boolean(errors?.unit) || undefined}
            onChange={(event) =>
              onChange({ ...item, unit: event.currentTarget.value })
            }
          />
          {errors?.unit && (
            <p className="text-xs font-medium text-destructive">{errors.unit}</p>
          )}
        </div>
      </div>

      {/* Row 2: Harga satuan + Jumlah sebelum potongan + Potongan barang */}
      <div className="grid min-w-0 items-end gap-2.5 sm:grid-cols-3">
        <CurrencyInput
          id={`${rowId}-unit-price`}
          label="Harga satuan"
          value={item.unit_price}
          error={errors?.unit_price}
          onValueChange={(unit_price) => onChange({ ...item, unit_price })}
        />
        <CurrencyInput
          id={`${rowId}-line-total`}
          label="Jumlah sebelum potongan"
          value={item.line_total}
          error={errors?.line_total}
          onValueChange={(line_total) => onChange({ ...item, line_total })}
        />
        <AmountOrPercentInput
          label="Potongan barang"
          value={item.discount ?? 0}
          baseAmount={item.line_total}
          error={errors?.discount}
          onValueChange={(discount) => onChange({ ...item, discount })}
        />
      </div>

      {/* Row 3: Kategori + Sisa stok + Subtotal */}
      <div className="grid min-w-0 items-end gap-2.5 sm:grid-cols-3">
        <div className="min-w-0 space-y-1.5">
          <label
            htmlFor={`${rowId}-expense-category`}
            className="flex min-h-5 items-center text-xs font-medium text-muted-foreground"
          >
            Kategori (opsional)
          </label>
          <select
            id={`${rowId}-expense-category`}
            value={item.expense_category ?? ""}
            onChange={(event) => {
              const raw = event.currentTarget.value;
              const matched = EXPENSE_CATEGORIES.find((cat) => cat === raw) ?? null;
              onChange({ ...item, expense_category: matched as ExpenseCategory | null });
            }}
            className="h-12 w-full rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <option value="">Belum dikategorikan</option>
            {EXPENSE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {EXPENSE_CATEGORY_LABELS[category]}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0 space-y-1.5">
          <label
            htmlFor={`${rowId}-stock-before`}
            className="inline-flex min-h-5 items-center gap-1 text-xs font-medium text-muted-foreground"
          >
            <span className="truncate">Sisa stok ({stockUnitHint})</span>
            <InfoTooltip
              label="Sisa stok sebelum restock"
              text="Opsional. Isi jumlah stok fisik di rak tepat sebelum barang baru ini ditambahkan (isi 0 jika rak kosong). Kosongkan jika tidak sempat menghitung."
            />
          </label>
          <Input
            id={`${rowId}-stock-before`}
            type="number"
            inputMode="decimal"
            min="0"
            step="any"
            placeholder="Opsional (0 jika kosong)"
            aria-invalid={Boolean(errors?.current_stock_before) || undefined}
            value={
              item.current_stock_before === null ||
                item.current_stock_before === undefined
                ? ""
                : item.current_stock_before
            }
            onChange={(event) => {
              const raw = event.currentTarget.value.trim();
              if (raw === "") {
                onChange({ ...item, current_stock_before: null });
                return;
              }
              const parsed = Number(raw);
              if (Number.isFinite(parsed) && parsed >= 0) {
                onChange({ ...item, current_stock_before: parsed });
              }
            }}
          />
          {errors?.current_stock_before && (
            <p className="text-xs font-medium text-destructive">
              {errors.current_stock_before}
            </p>
          )}
        </div>

        <div className="flex h-12 items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 text-sm font-semibold">
          <span className="text-xs font-medium text-muted-foreground">Subtotal</span>
          <span className="tabular-nums">
            {errors?.discount ? "—" : formatRupiah(calculateNetLineTotal(item))}
          </span>
        </div>
      </div>
    </div>
  );
}

export { ReceiptItemRow };
