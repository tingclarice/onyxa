"use client";

import { useId, useState } from "react";
import { Plus, TriangleAlert } from "lucide-react";
import { Input } from "@/components/ui/input";
import { findSupplierName } from "../../core/receipt-catalog-rules";
import { normalizeNameKey } from "../../core/receipt-line-rules";
import { isLowConfidence } from "../../core/receipt-review-rules";
import type { ReceiptSupplier } from "../../types/scan";

type SupplierPickerProps = {
  id?: string;
  value: string;
  suppliers: ReceiptSupplier[];
  confidence?: number;
  error?: string;
  onChange: (name: string) => void;
};

export function SupplierPicker({
  id,
  value,
  suppliers,
  confidence,
  error,
  onChange,
}: SupplierPickerProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const trimmed = value.trim();
  const query = normalizeNameKey(value);
  const options = suppliers.filter((entry) =>
    normalizeNameKey(entry.name).includes(query),
  );
  const exactMatch = findSupplierName(suppliers, value);
  const showCreateOption = Boolean(trimmed) && !exactMatch;
  const totalOptions = options.length + (showCreateOption ? 1 : 0);
  const expanded = open && totalOptions > 0;
  const notice =
    query && !exactMatch
      ? "Belum ada di daftar pemasok. Pemasok ini akan ditambahkan saat nota disimpan."
      : "";

  function choose(name: string) {
    onChange(name);
    setOpen(false);
    setActive(-1);
  }

  function highlight(index: number) {
    setActive(index);
    document
      .getElementById(`${inputId}-option-${index}`)
      ?.scrollIntoView({ block: "nearest" });
  }

  return (
    <div className="space-y-2">
      <label htmlFor={inputId} className="block text-base font-medium">
        Nama pemasok
      </label>
      {notice && (
        <p
          id={`${inputId}-notice`}
          role="status"
          className="flex items-start gap-2 text-sm text-amber-800 dark:text-amber-300"
        >
          <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
          {notice}
        </p>
      )}
      <div className="relative">
        <Input
          id={inputId}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? `${inputId}-list` : undefined}
          aria-activedescendant={
            expanded && active >= 0 && active < totalOptions
              ? `${inputId}-option-${active}`
              : undefined
          }
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={notice ? `${inputId}-notice` : undefined}
          autoComplete="off"
          placeholder="Cari atau ketik nama pemasok"
          value={value}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            onChange(event.currentTarget.value);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              setOpen(false);
              setActive(-1);
              return;
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
              event.preventDefault();
              setOpen(true);
              if (totalOptions > 0) {
                highlight(
                  event.key === "ArrowDown"
                    ? (active + 1) % totalOptions
                    : active <= 0
                      ? totalOptions - 1
                      : active - 1,
                );
              }
            } else if (event.key === "Enter" && open) {
              event.preventDefault();
              if (active >= 0 && active < options.length) {
                choose(options[active].name);
              } else if (showCreateOption && active === options.length) {
                choose(trimmed);
              } else {
                setOpen(false);
              }
            }
          }}
        />
        {expanded && (
          <ul
            id={`${inputId}-list`}
            role="listbox"
            aria-label="Daftar pemasok"
            className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-background p-1 shadow-md"
          >
            {options.map((entry, index) => (
              <li
                key={entry.id}
                id={`${inputId}-option-${index}`}
                role="option"
                aria-selected={exactMatch?.id === entry.id}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded px-3 py-2 hover:bg-muted ${
                  active === index ? "bg-muted" : ""
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(entry.name)}
              >
                <span>{entry.name}</span>
              </li>
            ))}
            {showCreateOption && (
              <li
                id={`${inputId}-option-${options.length}`}
                role="option"
                aria-selected={false}
                className={`flex cursor-pointer items-center gap-2 rounded px-3 py-2 text-sm font-medium text-primary hover:bg-muted ${
                  active === options.length ? "bg-muted" : ""
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(trimmed)}
              >
                <Plus aria-hidden="true" className="size-4 shrink-0" />
                <span>Tambah pemasok baru: &ldquo;{trimmed}&rdquo;</span>
              </li>
            )}
          </ul>
        )}
      </div>
      {confidence !== undefined && isLowConfidence(confidence) && (
        <p className="text-sm text-amber-800 dark:text-amber-300">Perlu dicek</p>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
