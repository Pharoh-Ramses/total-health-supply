"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { useRxView } from "@/components/rx-prices";
import { Input } from "@/components/ui/input";
import {
  formatListPrice,
  formatVariationCountLabel,
  isVariableProduct,
} from "@/lib/catalog/product-variants";
import { RX_ONLY_LABEL, withListPrice } from "@/lib/catalog/rx-price";
import type { SearchResult } from "@/lib/catalog/types";

type ProductSearchProps = {
  variant?: "header" | "hero";
  autoFocus?: boolean;
};

export function ProductSearch({
  variant = "header",
  autoFocus = false,
}: ProductSearchProps) {
  const router = useRouter();
  const inputId = useId();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const search = useCallback(async (term: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    if (term.trim().length < 2) {
      setResults([]);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    try {
      const response = await fetch(
        `/api/search?q=${encodeURIComponent(term.trim())}&limit=8`,
        { signal: controller.signal },
      );
      if (!response.ok) throw new Error("Search failed");
      const data = (await response.json()) as { results: SearchResult[] };
      setResults(data.results);
      setActiveIndex(-1);
    } catch (error) {
      if ((error as Error).name !== "AbortError") {
        setResults([]);
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void search(query);
    }, 120);

    return () => window.clearTimeout(timer);
  }, [query, search]);

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    }

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    setIsOpen(false);
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (!isOpen || results.length === 0) {
      if (event.key === "Enter") handleSubmit(event);
      return;
    }

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        setActiveIndex((prev) => (prev + 1) % results.length);
        break;
      case "ArrowUp":
        event.preventDefault();
        setActiveIndex((prev) => (prev <= 0 ? results.length - 1 : prev - 1));
        break;
      case "Enter":
        event.preventDefault();
        if (activeIndex >= 0 && results[activeIndex]) {
          setIsOpen(false);
          router.push(`/products/${results[activeIndex].slug}`);
        } else {
          handleSubmit(event);
        }
        break;
      case "Escape":
        setIsOpen(false);
        break;
    }
  }

  const showDropdown =
    isOpen && query.trim().length >= 2 && (isLoading || results.length > 0);

  return (
    <div ref={containerRef} className="relative w-full">
      <form onSubmit={handleSubmit} role="search">
        <label htmlFor={inputId} className="sr-only">
          Search products by name or SKU
        </label>
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <Input
            id={inputId}
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setIsOpen(true);
            }}
            onFocus={() => setIsOpen(true)}
            onKeyDown={handleKeyDown}
            autoFocus={autoFocus}
            autoComplete="off"
            inputSize={variant === "hero" ? "lg" : "md"}
            placeholder="Search by product name or SKU"
            className={[
              "pl-10",
              variant === "hero" ? "shadow-[var(--shadow-dropdown)]" : "",
            ].join(" ")}
          />
          {isLoading && (
            <span
              className="absolute right-3.5 top-1/2 size-4 -translate-y-1/2 animate-spin rounded-full border-2 border-border border-t-primary"
              aria-hidden
            />
          )}
        </div>
      </form>

      {showDropdown && (
        <div
          className="absolute top-[calc(100%+6px)] z-[var(--z-dropdown)] w-full overflow-hidden rounded-lg border border-border bg-bg shadow-[var(--shadow-dropdown)]"
          role="listbox"
          aria-label="Search suggestions"
        >
          {isLoading && results.length === 0 ? (
            <p className="px-4 py-3 font-display text-sm text-muted">
              Searching…
            </p>
          ) : (
            <ul>
              {results.map((result, index) => (
                <li key={result._id} role="option" aria-selected={index === activeIndex}>
                  <button
                    type="button"
                    className={[
                      "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors",
                      index === activeIndex ? "bg-surface" : "hover:bg-surface/70",
                    ].join(" ")}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => {
                      setIsOpen(false);
                      router.push(`/products/${result.slug}`);
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-sm font-medium text-ink">
                        {result.title}
                      </p>
                      {isVariableProduct(result) ? (
                        <p className="font-display text-xs text-muted">
                          {formatVariationCountLabel(result.variationCount ?? 0)}
                        </p>
                      ) : result.sku ? (
                        <p className="font-display text-xs text-muted">
                          SKU {result.sku}
                        </p>
                      ) : null}
                    </div>
                    <ResultPrice result={result} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="border-t border-border px-4 py-2">
            <button
              type="button"
              className="font-display text-xs font-medium text-primary hover:underline"
              onClick={() => {
                setIsOpen(false);
                router.push(`/search?q=${encodeURIComponent(query.trim())}`);
              }}
            >
              View all results for &ldquo;{query.trim()}&rdquo;
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ResultPrice({ result }: { result: SearchResult }) {
  const rx = useRxView(result);
  return (
    <span className="shrink-0 font-display text-sm font-semibold text-ink">
      {rx.kind === "rx_only" ? (
        <abbr title={RX_ONLY_LABEL} className="no-underline">
          Rx only
        </abbr>
      ) : (
        formatListPrice(rx.kind === "priced" ? withListPrice(result, rx.product) : result)
      )}
    </span>
  );
}

function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.3-4.3" />
    </svg>
  );
}
