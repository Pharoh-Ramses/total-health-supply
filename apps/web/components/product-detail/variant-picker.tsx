"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { ChoiceOption } from "@/components/product-detail/choice-option";
import { Input } from "@/components/ui/input";
import type { ProductVariation } from "@/lib/catalog/types";
import { formatPrice } from "@/lib/utils";

export type VariantChoice = {
  key: string;
  variation: ProductVariation;
  label: string;
  shortLabel: string;
};

type VariantPickerProps = {
  legend: string;
  choices: VariantChoice[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
  showPrices: boolean;
};

export const CARD_LIMIT = 8;
const RADIO_NAME = "product-variant";

function variantCountLabel(count: number): string {
  return `${count.toLocaleString()} option${count === 1 ? "" : "s"}`;
}

export function VariantPicker(props: VariantPickerProps) {
  return (
    <fieldset className="min-w-0">
      <legend className="flex w-full items-baseline justify-between gap-3 font-display text-sm font-medium text-ink">
        <span>{props.legend}</span>
        <span className="text-xs font-normal text-muted">
          {variantCountLabel(props.choices.length)}
        </span>
      </legend>
      {props.choices.length > CARD_LIMIT ? (
        <SearchableVariantList {...props} />
      ) : (
        <VariantCards {...props} />
      )}
    </fieldset>
  );
}

function VariantCards({
  choices,
  selectedKey,
  onSelect,
  showPrices,
}: VariantPickerProps) {
  return (
    <div className="mt-2.5 grid gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
      {choices.map((choice) => (
        <ChoiceOption
          key={choice.key}
          name={RADIO_NAME}
          value={choice.key}
          checked={choice.key === selectedKey}
          onSelect={() => onSelect(choice.key)}
        >
          <span className="min-w-0 flex-1 font-display">
            <span className="block text-sm font-medium leading-snug text-ink">
              {choice.shortLabel}
            </span>
            {choice.variation.sku ? (
              <span className="mt-0.5 block text-xs tabular-nums text-muted">
                SKU {choice.variation.sku}
              </span>
            ) : null}
          </span>
          {showPrices ? (
            <span className="shrink-0 font-display text-sm font-medium tabular-nums text-ink">
              {formatPrice(choice.variation.price)}
            </span>
          ) : null}
        </ChoiceOption>
      ))}
    </div>
  );
}

function searchTokens(text: string): string[] {
  return text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

function truncateQuery(query: string) {
  return query.length > 40 ? `${query.slice(0, 40)}…` : query;
}

function normalizedSku(value: string | null | undefined) {
  return (value ?? "").toLowerCase().replace(/\s+/g, "");
}

export function filterChoices(choices: VariantChoice[], query: string): VariantChoice[] {
  if (query === "") return choices;
  const exactSku = normalizedSku(query);
  const exact = choices.filter(
    (choice) => exactSku !== "" && normalizedSku(choice.variation.sku) === exactSku,
  );
  if (exact.length > 0) return exact;
  return choices.filter((choice) => matchesQuery(choice, query));
}

function matchesQuery(choice: VariantChoice, query: string): boolean {
  const sku = choice.variation.sku?.toLowerCase() ?? "";
  if (sku.includes(query)) return true;
  const tokens = searchTokens(`${choice.label} ${sku}`);
  const words = searchTokens(query);
  return (
    words.length > 0 &&
    words.every((word) => tokens.some((token) => token.startsWith(word)))
  );
}

function SearchableVariantList({
  choices,
  selectedKey,
  onSelect,
  showPrices,
}: VariantPickerProps) {
  const [query, setQuery] = useState("");
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const normalizedQuery = query.trim().toLowerCase();
  const searching = normalizedQuery !== "";
  const filtered = useMemo(
    () => filterChoices(choices, normalizedQuery),
    [choices, normalizedQuery],
  );

  useEffect(() => {
    const list = listRef.current;
    if (!list) return;
    const row = searching
      ? null
      : list.querySelector<HTMLInputElement>("input:checked")?.closest("label");
    list.scrollTop = row
      ? Math.max(0, row.offsetTop - (list.clientHeight - row.offsetHeight) / 2)
      : 0;
  }, [searching, normalizedQuery]);

  function clearSearch() {
    setQuery("");
    searchRef.current?.focus();
  }

  return (
    <div className="mt-2.5 space-y-2">
      <div className="relative">
        <label htmlFor="variant-search" className="sr-only">
          Find an option by name or SKU
        </label>
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          aria-hidden
          className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted"
        >
          <circle cx="7" cy="7" r="4.5" />
          <path d="m10.5 10.5 3 3" />
        </svg>
        <Input
          ref={searchRef}
          id="variant-search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Escape" && query) {
              event.preventDefault();
              setQuery("");
            }
          }}
          autoComplete="off"
          placeholder="Find an option by name or SKU"
          aria-describedby="variant-search-count"
          className="pl-10"
        />
      </div>
      <p
        id="variant-search-count"
        aria-live="polite"
        className={
          searching && filtered.length === 0
            ? "font-display text-sm font-medium text-ink [overflow-wrap:anywhere]"
            : "font-display text-xs text-muted [overflow-wrap:anywhere]"
        }
      >
        {!searching
          ? ""
          : filtered.length > 0
            ? `${filtered.length.toLocaleString()} of ${choices.length.toLocaleString()} options`
            : `No options match “${truncateQuery(query.trim())}”`}
      </p>
      {filtered.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-md border border-dashed border-border-strong px-4 py-4">
          <p className="font-display text-sm text-ink-secondary">
            Try a size, a SKU or part of the name.
          </p>
          <button
            type="button"
            onClick={clearSearch}
            className="inline-flex h-9 items-center rounded-md border border-border-input px-3.5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
          >
            Clear search
          </button>
        </div>
      ) : (
        <div
          ref={listRef}
          className="relative max-h-80 overflow-y-auto overscroll-contain rounded-md border border-border divide-y divide-border"
        >
          {filtered.map((choice) => (
            <ChoiceOption
              key={choice.key}
              name={RADIO_NAME}
              value={choice.key}
              checked={choice.key === selectedKey}
              onSelect={() => onSelect(choice.key)}
              layout="row"
            >
              <span className="min-w-0 flex-1 font-display">
                <span className="block text-sm leading-snug text-ink">
                  {choice.shortLabel}
                </span>
                {choice.variation.sku ? (
                  <span className="mt-0.5 block text-xs tabular-nums text-muted">
                    SKU {choice.variation.sku}
                  </span>
                ) : null}
              </span>
              {showPrices ? (
                <span className="shrink-0 font-display text-sm font-medium tabular-nums text-ink">
                  {formatPrice(choice.variation.price)}
                </span>
              ) : null}
            </ChoiceOption>
          ))}
        </div>
      )}
    </div>
  );
}
