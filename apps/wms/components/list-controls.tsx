"use client";

import { useEffect, useRef } from "react";

import { inputClass } from "@/components/ui";

export type SearchBy = "name" | "sku";
export type SearchState = { search: string; searchBy: SearchBy };
type Option<T extends string> = { id: T; label: string };

export const chipClass =
  "relative inline-flex h-9 items-center gap-1.5 rounded-md border font-display text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary";

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<Option<T> & { count?: number | null }>;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="wms-scroll inline-flex max-w-full self-start overflow-x-auto rounded-md bg-surface p-1"
    >
      {options.map((entry) => (
        <button
          key={entry.id}
          type="button"
          aria-pressed={value === entry.id}
          onClick={() => onChange(entry.id)}
          className={[
            "shrink-0 whitespace-nowrap rounded-sm px-3 py-1.5 font-display text-sm font-medium",
            value === entry.id
              ? "bg-bg text-ink shadow-[0_1px_2px_oklch(0.22_0.025_230/0.08)]"
              : "text-ink-secondary hover:text-ink",
          ].join(" ")}
        >
          {entry.label}
          {entry.count != null ? (
            <span className="ml-1.5 tabular-nums text-muted">
              {entry.count.toLocaleString()}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export function ChipSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T | null;
  options: ReadonlyArray<Option<T>>;
  onChange: (value: T | null) => void;
}) {
  return (
    <label
      className={`${chipClass} pl-3 pr-2 ${value ? "border-primary/40 bg-primary-subtle" : "border-border hover:border-border-strong"}`}
    >
      <span className="text-muted">{label}</span>
      <select
        value={value ?? ""}
        onChange={(event) =>
          onChange(
            options.find((option) => option.id === event.target.value)?.id ??
              null,
          )
        }
        className="cursor-pointer appearance-none bg-transparent pr-5 font-medium text-ink outline-none [field-sizing:content]"
      >
        <option value="">Any</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
      <svg
        viewBox="0 0 16 16"
        className="pointer-events-none absolute right-2 size-3.5 text-muted"
        aria-hidden="true"
      >
        <path
          d="M4.5 6.5L8 10l3.5-3.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </label>
  );
}

/** Without `filter.searchBy` it is a plain search box named by `label`, with no name or SKU switch. */
export function SearchBox({
  filter,
  onChange,
  label = "Search",
}: {
  filter: { search: string; searchBy?: SearchBy };
  onChange: (change: Partial<SearchState>) => void;
  label?: string;
}) {
  const by = filter.searchBy;
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        input.current?.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="flex min-w-0 gap-2 md:w-[28rem]">
      <div className="relative min-w-0 flex-1">
        <svg
          viewBox="0 0 16 16"
          className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted"
          aria-hidden="true"
        >
          <circle
            cx="7"
            cy="7"
            r="4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M10.5 10.5L14 14"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
        <input
          ref={input}
          type="search"
          aria-label={
            by === "sku"
              ? "Search by SKU prefix"
              : by === "name"
                ? "Search by product name"
                : label
          }
          className={`${inputClass} pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden`}
          value={filter.search}
          onChange={(event) => onChange({ search: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Escape") onChange({ search: "" });
          }}
          placeholder={
            by === "sku"
              ? "SKU starts with…"
              : by === "name"
                ? "Search product names"
                : label
          }
        />
        {filter.search === "" ? (
          <kbd className="pointer-events-none absolute right-2.5 hidden md:block top-1/2 -translate-y-1/2 rounded-sm border border-border px-1.5 font-display text-xs text-muted">
            /
          </kbd>
        ) : (
          <button
            type="button"
            onClick={() => {
              onChange({ search: "" });
              input.current?.focus();
            }}
            aria-label="Clear search"
            className="absolute right-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-sm text-muted hover:bg-surface hover:text-ink"
          >
            <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
              <path
                d="M4 4l8 8M12 4l-8 8"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </button>
        )}
      </div>
      {by === undefined ? null : (
        <div
          role="group"
          aria-label="Search by"
          className="inline-flex shrink-0 rounded-md border border-border p-0.5"
        >
          {(["name", "sku"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={by === option}
              onClick={() => {
                onChange({ searchBy: option });
                input.current?.focus();
              }}
              className={[
                "rounded-sm px-2.5 font-display text-sm font-medium",
                by === option
                  ? "bg-surface-raised text-ink"
                  : "text-muted hover:text-ink",
              ].join(" ")}
            >
              {option === "name" ? "Name" : "SKU"}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
