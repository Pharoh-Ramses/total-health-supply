"use client";

import { useRef, useState } from "react";

import { cn } from "@/lib/utils";

export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 999;

export const QUANTITY_ERROR = `Enter a whole number from ${MIN_QUANTITY} to ${MAX_QUANTITY}.`;

type QuantityInputProps = {
  id: string;
  value: number;
  onChange: (value: number) => void;
  onInvalidChange?: (invalid: boolean) => void;
  label: string;
  size?: "sm" | "md";
  stepper?: boolean;
  disabled?: boolean;
  className?: string;
};

export function parseQuantity(raw: string): number | null {
  if (!/^\d{1,3}$/.test(raw)) return null;
  const value = Number(raw);
  return value >= MIN_QUANTITY && value <= MAX_QUANTITY ? value : null;
}

export function clampQuantity(value: number): number {
  if (!Number.isFinite(value)) return MIN_QUANTITY;
  return Math.min(Math.max(Math.trunc(value), MIN_QUANTITY), MAX_QUANTITY);
}

export function quantityErrorId(id: string) {
  return `${id}-error`;
}

export function QuantityError({ id, className }: { id: string; className?: string }) {
  return (
    <p
      id={quantityErrorId(id)}
      role="alert"
      className={cn("font-display text-xs font-medium text-danger", className)}
    >
      {QUANTITY_ERROR}
    </p>
  );
}

export function QuantityInput({
  id,
  value,
  onChange,
  onInvalidChange,
  label,
  size = "md",
  stepper = false,
  disabled = false,
  className,
}: QuantityInputProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const valueOnFocus = useRef(value);
  const shown = draft ?? String(value);
  const invalid = draft !== null && draft !== "" && parseQuantity(draft) === null;

  function updateDraft(next: string | null) {
    setDraft(next);
    onInvalidChange?.(next !== null && next !== "" && parseQuantity(next) === null);
  }

  function commit() {
    if (draft === null) return;
    if (draft === "") {
      onChange(valueOnFocus.current);
      updateDraft(null);
      return;
    }
    const parsed = parseQuantity(draft);
    if (parsed === null) return;
    onChange(parsed);
    valueOnFocus.current = parsed;
    updateDraft(null);
  }

  function step(delta: number) {
    const base = draft !== null && /^\d+$/.test(draft) ? Number(draft) : value;
    const next = clampQuantity(base + delta);
    onChange(next);
    valueOnFocus.current = next;
    updateDraft(null);
  }

  const height = size === "sm" ? "h-10 sm:h-9" : "h-11";

  const input = (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      maxLength={6}
      role="spinbutton"
      aria-label={label}
      aria-valuemin={MIN_QUANTITY}
      aria-valuemax={MAX_QUANTITY}
      aria-valuenow={invalid ? undefined : value}
      aria-valuetext={invalid ? `${draft}, not a valid quantity` : undefined}
      aria-invalid={invalid || undefined}
      aria-describedby={invalid ? quantityErrorId(id) : undefined}
      value={shown}
      disabled={disabled}
      onFocus={(event) => {
        if (!invalid) valueOnFocus.current = value;
        event.currentTarget.select();
      }}
      onChange={(event) => {
        const next = event.target.value.trim();
        updateDraft(next);
        const parsed = parseQuantity(next);
        if (parsed !== null) onChange(parsed);
      }}
      onBlur={commit}
      onKeyDown={(event) => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape" && draft !== null) {
          onChange(valueOnFocus.current);
          updateDraft(null);
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          step(1);
        }
        if (event.key === "ArrowDown") {
          event.preventDefault();
          step(-1);
        }
      }}
      className={cn(
        "min-w-0 text-center font-display tabular-nums",
        "focus:outline-none disabled:opacity-50",
        shown.length > 3 ? "text-xs" : "text-sm",
        height,
        invalid ? "bg-danger-subtle text-danger" : "bg-bg text-ink",
        stepper
          ? cn("w-12 border-x", invalid ? "border-danger" : "border-border-input")
          : cn(
              "rounded-md border px-2 transition-[border-color,box-shadow] duration-[var(--duration-fast)] focus:ring-2",
              invalid
                ? "border-danger focus:border-danger focus:ring-danger/30"
                : "border-border-input hover:border-ink-secondary focus:border-primary focus:ring-primary/25",
            ),
        !stepper && (className ?? "w-16"),
      )}
    />
  );

  if (!stepper) return input;

  return (
    <div
      className={cn(
        "inline-flex items-stretch overflow-hidden rounded-md border bg-bg focus-within:ring-2",
        invalid
          ? "border-danger focus-within:border-danger focus-within:ring-danger/30"
          : "border-border-input focus-within:border-primary focus-within:ring-primary/25",
        disabled && "opacity-50",
        className,
      )}
    >
      <StepButton
        label={`Decrease ${label.toLowerCase()}`}
        disabled={disabled || (!invalid && value <= MIN_QUANTITY)}
        onClick={() => step(-1)}
        height={height}
      >
        <path d="M4 8h8" />
      </StepButton>
      {input}
      <StepButton
        label={`Increase ${label.toLowerCase()}`}
        disabled={disabled || (!invalid && value >= MAX_QUANTITY)}
        onClick={() => step(1)}
        height={height}
      >
        <path d="M4 8h8M8 4v8" />
      </StepButton>
    </div>
  );
}

function StepButton({
  label,
  disabled,
  onClick,
  height,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  height: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      tabIndex={-1}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex w-10 items-center justify-center text-ink-secondary transition-colors hover:bg-surface hover:text-ink disabled:pointer-events-none disabled:opacity-40",
        height,
      )}
    >
      <svg
        viewBox="0 0 16 16"
        className="size-4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        aria-hidden
      >
        {children}
      </svg>
    </button>
  );
}
