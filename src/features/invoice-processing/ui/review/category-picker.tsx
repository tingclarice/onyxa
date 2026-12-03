"use client";

import { useId, useState } from "react";
import { Plus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { findCategoryName } from "../../core/receipt-catalog-rules";
import { normalizeNameKey } from "../../core/receipt-line-rules";

type CategoryPickerProps = {
  id?: string;
  value: string;
  categories: string[];
  error?: string;
  onChange: (category: string | null) => void;
};

export function CategoryPicker({
  id,
  value,
  categories,
  error,
  onChange,
}: CategoryPickerProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const trimmed = value.trim();
  const query = normalizeNameKey(value);
  const options = categories.filter((entry) =>
    normalizeNameKey(entry).includes(query),
  );
  const exactMatch = findCategoryName(categories, value);
  const showCreateOption = Boolean(trimmed) && !exactMatch;
  const totalOptions = options.length + (showCreateOption ? 1 : 0);
  const expanded = open && totalOptions > 0;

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
    <div className="min-w-0 space-y-1.5">
      <label
        htmlFor={inputId}
        className="flex min-h-5 items-center text-xs font-medium text-muted-foreground"
      >
        Kategori barang (opsional)
      </label>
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
          autoComplete="off"
          maxLength={80}
          placeholder="Contoh: Minuman"
          value={value}
          onFocus={() => setOpen(true)}
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            const raw = event.currentTarget.value;
            onChange(raw === "" ? null : raw);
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
                choose(options[active]);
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
            aria-label="Daftar kategori barang"
            className="absolute z-30 mt-1 max-h-56 w-full overflow-auto rounded-md border bg-background p-1 shadow-md"
          >
            {options.map((entry, index) => (
              <li
                key={entry}
                id={`${inputId}-option-${index}`}
                role="option"
                aria-selected={exactMatch === entry}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded px-3 py-2 text-sm hover:bg-muted ${
                  active === index ? "bg-muted" : ""
                }`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(entry)}
              >
                <span>{entry}</span>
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
                <span>Tambah &ldquo;{trimmed}&rdquo; sebagai kategori baru</span>
              </li>
            )}
          </ul>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
