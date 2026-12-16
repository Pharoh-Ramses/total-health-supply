"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import {
  useDeferredValue,
  useId,
  useState,
  type KeyboardEvent,
  type Ref,
} from "react";
import { api } from "@ths/backend/api";

import { ProductStatusBadge, inputClass } from "@/components/ui";

export type SkuRow = FunctionReturnType<
  typeof api.inventory.inventoryPage
>["page"][number];

const RESULT_LIMIT = 8;

function useSkuSearch(searchBy: "name" | "sku", search: string) {
  return useQuery(
    api.inventory.inventoryPage,
    search === ""
      ? "skip"
      : {
          search,
          searchBy,
          view: "all",
          paginationOpts: { numItems: 6, cursor: null },
        },
  );
}

export function useExactSku(sku: string): SkuRow | null | undefined {
  const page = useQuery(api.inventory.inventoryPage, {
    search: sku,
    searchBy: "sku",
    view: "all",
    paginationOpts: { numItems: 1, cursor: null },
  });
  if (page === undefined) return undefined;
  const row = page.page[0];
  return row && row.sku === sku ? row : null;
}

export function SkuPicker({
  onPick,
  disabled = false,
  search,
  ref,
}: {
  onPick: (row: SkuRow) => void;
  disabled?: boolean;
  search?: { value: string; onChange: (value: string) => void };
  ref?: Ref<HTMLInputElement>;
}) {
  const base = useId();
  const [draft, setDraft] = useState("");
  const query = search?.value ?? draft;
  const setQuery = search?.onChange ?? setDraft;
  const [placement, setPlacement] = useState<"above" | "below" | null>(null);
  const [active, setActive] = useState(0);
  const input = placement ? query.trim() : "";
  const needle = useDeferredValue(input);
  const upper = needle.toUpperCase();
  const bySku = useSkuSearch("sku", needle);
  const byUpperSku = useSkuSearch("sku", upper === needle ? "" : upper);
  const byName = useSkuSearch("name", needle);
  const loading =
    needle !== "" &&
    (bySku === undefined ||
      byName === undefined ||
      (upper !== needle && byUpperSku === undefined));
  const seen = new Set<string>();
  const results: SkuRow[] = [];
  for (const row of [
    ...(bySku?.page ?? []),
    ...(byUpperSku?.page ?? []),
    ...(byName?.page ?? []),
  ]) {
    if (seen.has(row.skuId) || results.length >= RESULT_LIMIT) continue;
    seen.add(row.skuId);
    results.push(row);
  }
  const open =
    input !== "" && input === needle && !loading && results.length > 0;
  const highlighted = Math.min(active, results.length - 1);

  function pick(row: SkuRow) {
    onPick(row);
    setQuery("");
    setActive(0);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const delta = event.key === "ArrowDown" ? 1 : -1;
      const next = (highlighted + delta + results.length) % results.length;
      setActive(next);
      document
        .getElementById(`${base}-option-${next}`)
        ?.scrollIntoView?.({ block: "nearest" });
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (open) pick(results[highlighted]);
    } else if (event.key === "Escape") {
      setQuery("");
    }
  }

  return (
    <div className="relative min-w-0 flex-1 font-display text-sm">
      <svg
        viewBox="0 0 16 16"
        className="pointer-events-none absolute left-3 top-5 size-4 -translate-y-1/2 text-muted"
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
        ref={ref}
        id={base}
        type="text"
        role="combobox"
        aria-label="Add a product by name or SKU"
        aria-expanded={open}
        aria-controls={`${base}-list`}
        aria-autocomplete="list"
        aria-activedescendant={
          open ? `${base}-option-${highlighted}` : undefined
        }
        autoComplete="off"
        placeholder="Add a product by name or SKU"
        value={query}
        disabled={disabled}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        onFocus={(event) => {
          const { top, bottom } = event.currentTarget.getBoundingClientRect();
          const below = window.innerHeight - bottom;
          setPlacement(below < 400 && top > below ? "above" : "below");
        }}
        onBlur={() => {
          setPlacement(null);
          if (!search) setDraft("");
        }}
        className={`${inputClass} pl-9 placeholder:text-muted disabled:opacity-60`}
      />
      {open ? (
        <ul
          id={`${base}-list`}
          role="listbox"
          aria-label="Matching products"
          className={`wms-scroll absolute left-0 z-[var(--z-dropdown)] max-h-[min(24rem,40dvh)] w-full overflow-y-auto rounded-md border border-border bg-bg p-1 shadow-[var(--shadow-dropdown)] ${placement === "above" ? "bottom-full mb-1" : "top-full mt-1"}`}
        >
          {results.map((row, index) => (
            <li
              key={row.skuId}
              id={`${base}-option-${index}`}
              role="option"
              aria-selected={index === highlighted}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(row);
              }}
              onMouseEnter={() => setActive(index)}
              className={[
                "flex cursor-pointer items-center justify-between gap-3 rounded-sm px-2.5 py-2",
                index === highlighted ? "bg-primary-subtle" : "",
              ].join(" ")}
            >
              <span className="min-w-0">
                <span className="block wrap-anywhere text-ink">{row.title}</span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                  <span className="wrap-anywhere tabular-nums">{row.sku}</span>
                  {row.status !== "active" ? (
                    <ProductStatusBadge status={row.status} />
                  ) : null}
                </span>
              </span>
              <span className="shrink-0 text-right text-xs tabular-nums text-muted">
                {row.onHand.toLocaleString()} on hand
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {input !== "" && !open ? (
        <p className="mt-1 text-xs wrap-anywhere text-muted" role="status">
          {input !== needle || loading
            ? "Searching…"
            : `No product has a name or SKU matching “${query.trim()}”.`}
        </p>
      ) : null}
    </div>
  );
}
