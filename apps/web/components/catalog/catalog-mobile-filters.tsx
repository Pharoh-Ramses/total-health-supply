"use client";

import { useEffect, useRef } from "react";

import { CatalogFilters } from "@/components/catalog/catalog-filters";
import { Button } from "@/components/ui/button";
import type { CatalogParams } from "@/lib/catalog-params";
import type { BrandItem, CategoryItem } from "@/lib/catalog/types";

type CatalogMobileFiltersProps = {
  params: CatalogParams;
  categories: CategoryItem[];
  brands: BrandItem[];
  activeFilterCount: number;
};

export function CatalogMobileFilters({
  params,
  categories,
  brands,
  activeFilterCount,
}: CatalogMobileFiltersProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      document.body.style.overflow = "";
    };

    dialog.addEventListener("close", handleClose);
    return () => dialog.removeEventListener("close", handleClose);
  }, []);

  function openDialog() {
    const dialog = dialogRef.current;
    if (!dialog) return;
    document.body.style.overflow = "hidden";
    dialog.showModal();
  }

  function closeDialog() {
    dialogRef.current?.close();
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="h-10 lg:hidden"
        onClick={openDialog}
        aria-haspopup="dialog"
      >
        Filters
        {activeFilterCount > 0 && (
          <span className="rounded-full bg-primary px-1.5 py-0.5 text-xs text-bg">
            {activeFilterCount}
          </span>
        )}
      </Button>

      <dialog
        ref={dialogRef}
        className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85vh] w-full max-w-none rounded-t-lg border border-border bg-bg p-0 shadow-[var(--shadow-dropdown)] backdrop:bg-ink/30 open:animate-none lg:hidden"
        aria-label="Product filters"
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="font-display text-base font-semibold text-ink">Filters</h2>
          <button
            type="button"
            onClick={closeDialog}
            className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-md font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
          >
            Done
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-5">
          <CatalogFilters
            params={params}
            categories={categories}
            brands={brands}
          />
        </div>
      </dialog>
    </>
  );
}
