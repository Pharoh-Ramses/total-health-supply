"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { CatalogFilters } from "@/components/catalog/catalog-filters";
import {
  buildCatalogUrl,
  clearCatalogFilters,
  type CatalogParams,
} from "@/lib/catalog-params";
import type { BrandItem, CategoryItem } from "@/lib/catalog/types";

type CatalogMobileFiltersProps = {
  params: CatalogParams;
  categories: CategoryItem[];
  brands: BrandItem[];
  exactCounts: { categories: boolean; brands: boolean };
  activeFilterCount: number;
};

export function CatalogMobileFilters({
  params,
  categories,
  brands,
  exactCounts,
  activeFilterCount,
}: CatalogMobileFiltersProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const location = buildCatalogUrl(params);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const unlock = () => {
      document.documentElement.style.overflow = "";
    };
    dialog.addEventListener("close", unlock);
    return () => {
      dialog.removeEventListener("close", unlock);
      unlock();
    };
  }, []);

  useEffect(() => {
    dialogRef.current?.close();
  }, [location]);

  function openDialog() {
    const dialog = dialogRef.current;
    if (!dialog) return;
    document.documentElement.style.overflow = "hidden";
    dialog.showModal();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  return (
    <>
      <button
        type="button"
        className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-md border border-border-input bg-bg px-3 font-display text-sm font-medium text-ink transition-colors hover:bg-surface sm:h-10 lg:hidden"
        onClick={openDialog}
        aria-haspopup="dialog"
      >
        <svg
          viewBox="0 0 16 16"
          className="size-4 text-ink-secondary"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          aria-hidden
        >
          <path d="M2.5 4.5h11M4.5 8h7M6.5 11.5h3" />
        </svg>
        Filters
        {activeFilterCount > 0 && (
          <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-xs tabular-nums text-bg">
            {activeFilterCount}
            <span className="sr-only"> active</span>
          </span>
        )}
      </button>

      <dialog
        ref={dialogRef}
        aria-labelledby="catalog-filters-title"
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog();
        }}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none flex-col overflow-hidden rounded-t-xl border border-border bg-bg p-0 text-ink shadow-[var(--shadow-dropdown)] backdrop:bg-black/50 open:flex lg:hidden"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-2">
          <h2
            id="catalog-filters-title"
            className="font-display text-base font-semibold text-ink"
          >
            Filters
          </h2>
          <div className="flex items-center gap-1">
            {activeFilterCount > 0 && (
              <Link
                href={clearCatalogFilters(params)}
                className="inline-flex min-h-11 items-center rounded-md px-3 font-display text-sm font-medium text-primary hover:bg-surface"
              >
                Clear all
              </Link>
            )}
            <button
              type="button"
              onClick={closeDialog}
              className="inline-flex min-h-11 items-center rounded-md px-3 font-display text-sm font-semibold text-ink hover:bg-surface"
            >
              Done
            </button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4">
          <CatalogFilters
            params={params}
            categories={categories}
            brands={brands}
            exactCounts={exactCounts}
          />
        </div>
      </dialog>
    </>
  );
}
