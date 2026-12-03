"use client";

import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatRupiah } from "@/lib/utils/format";
import {
  calculateAmountPercent,
  calculatePercentAmount,
} from "../../core/receipt-review-rules";

type InputMode = "rp" | "percent";

type AmountOrPercentInputProps = {
  label: string;
  value: number;
  baseAmount: number;
  onValueChange: (value: number) => void;
  error?: string;
  id?: string;
  disabled?: boolean;
};

export function AmountOrPercentInput({
  label,
  value,
  baseAmount,
  onValueChange,
  error,
  id,
  disabled,
}: AmountOrPercentInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [mode, setMode] = useState<InputMode>("rp");
  const [rpDraft, setRpDraft] = useState<string | null>(null);
  const [percentDraft, setPercentDraft] = useState<string>("");

  const formattedRp = Number.isFinite(value) ? formatRupiah(value) : "";

  function switchMode(nextMode: InputMode) {
    if (nextMode === mode) return;
    setMode(nextMode);
    setRpDraft(null);
    if (nextMode === "percent") {
      const derived = calculateAmountPercent(baseAmount, value);
      setPercentDraft(derived > 0 ? String(derived) : "");
    }
  }

  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={inputId} className="block text-sm font-medium">
          {label}
        </label>
        <div
          role="group"
          aria-label={`Satuan ${label}`}
          className="inline-flex rounded-md border bg-muted/40 p-0.5 text-xs font-medium"
        >
          <button
            type="button"
            disabled={disabled}
            aria-pressed={mode === "rp"}
            onClick={() => switchMode("rp")}
            className={cn(
              "rounded px-2 py-0.5 transition-colors",
              mode === "rp"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            Rp
          </button>
          <button
            type="button"
            disabled={disabled}
            aria-pressed={mode === "percent"}
            onClick={() => switchMode("percent")}
            className={cn(
              "rounded px-2 py-0.5 transition-colors",
              mode === "percent"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            %
          </button>
        </div>
      </div>

      {mode === "rp" ? (
        <Input
          id={inputId}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          disabled={disabled}
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className={cn(
            "tabular-nums",
            error && "border-destructive focus-visible:ring-destructive/30",
          )}
          value={rpDraft ?? formattedRp}
          onFocus={() => setRpDraft(value === 0 ? "" : String(value))}
          onBlur={() => setRpDraft(null)}
          onChange={(event) => {
            const digits = event.currentTarget.value.replace(/\D/g, "");
            const sign = event.currentTarget.value.trimStart().startsWith("-") ? "-" : "";
            setRpDraft(sign + digits);
            onValueChange(digits === "" ? 0 : Number(sign + digits));
          }}
        />
      ) : (
        <div className="space-y-1">
          <div className="relative">
            <Input
              id={inputId}
              type="number"
              inputMode="decimal"
              min="0"
              max="100"
              step="any"
              placeholder="0"
              disabled={disabled}
              aria-invalid={Boolean(error) || undefined}
              aria-describedby={error ? `${inputId}-error` : undefined}
              className={cn(
                "pr-8 tabular-nums",
                error && "border-destructive focus-visible:ring-destructive/30",
              )}
              value={percentDraft}
              onChange={(event) => {
                const raw = event.currentTarget.value;
                setPercentDraft(raw);
                const parsed = Number(raw);
                onValueChange(
                  raw === "" || !Number.isFinite(parsed)
                    ? 0
                    : calculatePercentAmount(baseAmount, Math.max(0, parsed)),
                );
              }}
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground"
            >
              %
            </span>
          </div>
          <p className="text-xs text-muted-foreground tabular-nums">
            = {formatRupiah(value)}
          </p>
        </div>
      )}

      {error && (
        <p id={`${inputId}-error`} className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
