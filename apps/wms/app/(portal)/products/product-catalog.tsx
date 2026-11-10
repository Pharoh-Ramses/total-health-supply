"use client";

import { usePaginatedQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { api } from "@ths/backend/api";
import {
  Badge,
  Field,
  LoadMore,
  PageHeader,
  ProductStatusBadge,
  inputClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { SyncPanel } from "@/components/sync-panel";
import { useCommand } from "@/components/use-command";

import {
  CATALOG_VIEWS,
  catalogHref,
  type CatalogFilter,
} from "./catalog-filter";

type Row = FunctionReturnType<typeof api.skus.productsPage>["page"][number];

const PAGE = 50;

const DISTRIBUTION: Record<Row["distributionClass"], string> = {
  otc: "OTC",
  provider_only: "Provider only",
  unclassified: "Unclassified",
};

export function ProductCatalog({ initial }: { initial: CatalogFilter }) {
  const [filter, setFilter] = useState(initial);
  const [creating, setCreating] = useState(false);
  const search = useDeferredValue(filter.search);
  const { results, status, loadMore } = usePaginatedQuery(
    api.skus.productsPage,
    { search, searchBy: filter.searchBy, view: filter.view },
    { initialNumItems: PAGE },
  );
  const stale = search !== filter.search;

  function update(change: Partial<CatalogFilter>) {
    const next = { ...filter, ...change };
    setFilter(next);
    window.history.replaceState(null, "", catalogHref(next));
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        actions={
          <>
            <Link className={secondaryButton} href="/products/import">
              Import catalog
            </Link>
            <button
              type="button"
              className={primaryButton}
              aria-expanded={creating}
              onClick={() => setCreating(!creating)}
            >
              Add product
            </button>
          </>
        }
      >
        Manage the products and listings on the Total Health Supply website.
      </PageHeader>
      <SyncPanel source="woo" />
      {creating ? <NewProduct onClose={() => setCreating(false)} /> : null}

      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <ViewTabs view={filter.view} onChange={(view) => update({ view })} />
        <SearchBox filter={filter} onChange={update} />
      </div>

      {status === "LoadingFirstPage" || results.length > 0 ? (
        <div
          className={`overflow-x-auto transition-opacity duration-150 ${stale ? "opacity-60" : ""}`}
        >
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">Products</caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Product
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium sm:table-cell"
                >
                  SKU
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium md:table-cell"
                >
                  Website
                </th>
                <th scope="col" className="py-2.5 pr-4 text-right font-medium">
                  Price
                </th>
                <th
                  scope="col"
                  className="whitespace-nowrap py-2.5 text-right font-medium"
                >
                  Free stock
                </th>
              </tr>
            </thead>
            <tbody>
              {status === "LoadingFirstPage" ? (
                <SkeletonRows />
              ) : (
                results.map((row) => (
                  <ProductRow
                    key={row._id}
                    row={row}
                    showStatus={filter.view === "all"}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {status !== "LoadingFirstPage" && results.length === 0 ? (
        <EmptyResult filter={filter} onChange={update} />
      ) : null}

      {results.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-3 font-display text-sm text-muted">
          <p aria-live="polite">
            {status === "Exhausted"
              ? `${results.length.toLocaleString()} ${results.length === 1 ? "product" : "products"}`
              : `Showing the first ${results.length.toLocaleString()}`}
          </p>
          <LoadMore status={status} onMore={() => loadMore(PAGE)} />
        </div>
      ) : null}
    </div>
  );
}

function ViewTabs({
  view,
  onChange,
}: {
  view: CatalogFilter["view"];
  onChange: (view: CatalogFilter["view"]) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Product status"
      className="inline-flex self-start rounded-md bg-surface p-1"
    >
      {CATALOG_VIEWS.map((entry) => (
        <button
          key={entry.id}
          type="button"
          aria-pressed={view === entry.id}
          onClick={() => onChange(entry.id)}
          className={[
            "rounded-sm px-3 py-1.5 font-display text-sm font-medium",
            view === entry.id
              ? "bg-bg text-ink shadow-[0_1px_2px_oklch(0.22_0.025_230/0.08)]"
              : "text-ink-secondary hover:text-ink",
          ].join(" ")}
        >
          {entry.label}
        </button>
      ))}
    </div>
  );
}

function SearchBox({
  filter,
  onChange,
}: {
  filter: CatalogFilter;
  onChange: (change: Partial<CatalogFilter>) => void;
}) {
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
            filter.searchBy === "sku"
              ? "Search by SKU prefix"
              : "Search by product name"
          }
          className={`${inputClass} pl-9 pr-9 [&::-webkit-search-cancel-button]:hidden`}
          value={filter.search}
          onChange={(event) => onChange({ search: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Escape") onChange({ search: "" });
          }}
          placeholder={
            filter.searchBy === "sku"
              ? "SKU starts with…"
              : "Search product names"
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
      <div
        role="group"
        aria-label="Search by"
        className="inline-flex shrink-0 rounded-md border border-border p-0.5"
      >
        {(["name", "sku"] as const).map((by) => (
          <button
            key={by}
            type="button"
            aria-pressed={filter.searchBy === by}
            onClick={() => {
              onChange({ searchBy: by });
              input.current?.focus();
            }}
            className={[
              "rounded-sm px-2.5 font-display text-sm font-medium",
              filter.searchBy === by
                ? "bg-surface-raised text-ink"
                : "text-muted hover:text-ink",
            ].join(" ")}
          >
            {by === "name" ? "Name" : "SKU"}
          </button>
        ))}
      </div>
    </div>
  );
}

function ProductRow({ row, showStatus }: { row: Row; showStatus: boolean }) {
  return (
    <tr className="relative border-b border-border hover:bg-surface">
      <td className="py-2.5 pr-4">
        <div className="flex items-center gap-3">
          {row.imageUrl ? (
            <div className="relative size-11 shrink-0 overflow-hidden rounded-sm border border-border bg-white">
              <Image
                unoptimized
                fill
                sizes="44px"
                src={row.imageUrl}
                alt=""
                loading="lazy"
                className="object-contain p-0.5"
              />
            </div>
          ) : (
            <div className="grid size-11 shrink-0 place-items-center rounded-sm bg-surface text-border-strong">
              <svg viewBox="0 0 20 20" className="size-5" aria-hidden="true">
                <rect
                  x="3"
                  y="4"
                  width="14"
                  height="12"
                  rx="2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                />
                <path
                  d="M3.5 13.5l4-4 3.5 3.5 2-2 3.5 3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>
          )}
          <div className="min-w-0">
            <Link
              href={`/products/${row._id}`}
              className="line-clamp-2 font-medium text-ink after:absolute after:inset-0 hover:text-primary"
            >
              {row.title}
            </Link>
            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              <span className="tabular-nums sm:hidden">{row.sku}</span>
              {row.brand ? <span>{row.brand}</span> : null}
              <span>{DISTRIBUTION[row.distributionClass]}</span>
              {showStatus || row.status !== "active" ? (
                <ProductStatusBadge status={row.status} />
              ) : null}
              {row.notOnWoo ? (
                <Badge tone="caution">Not on WooCommerce</Badge>
              ) : null}
            </div>
          </div>
        </div>
      </td>
      <td className="hidden whitespace-nowrap pr-4 tabular-nums text-ink-secondary sm:table-cell">
        {row.sku}
      </td>
      <td className="hidden pr-4 md:table-cell">
        <span
          className={`inline-flex items-center gap-1.5 whitespace-nowrap ${row.published ? "text-ink-secondary" : "text-muted"}`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${row.published ? "bg-accent" : "border border-muted"}`}
          />
          {row.published ? "Published" : "Hidden"}
        </span>
      </td>
      <td
        className={`whitespace-nowrap pr-4 text-right tabular-nums ${row.retailPrice === null ? "text-muted" : "text-ink"}`}
      >
        {money(row.retailPrice)}
      </td>
      <td
        className={`text-right tabular-nums ${row.available > 0 ? "font-medium text-ink" : "text-muted"}`}
      >
        {row.available.toLocaleString()}
      </td>
    </tr>
  );
}

function SkeletonRows() {
  return Array.from({ length: 8 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-2.5 pr-4">
        <div className="flex animate-pulse items-center gap-3">
          <div className="size-11 rounded-sm bg-surface-raised" />
          <div className="space-y-1.5">
            <div className="h-3.5 w-64 max-w-[50vw] rounded-sm bg-surface-raised" />
            <div className="h-3 w-24 rounded-sm bg-surface" />
          </div>
        </div>
      </td>
      <td className="hidden pr-4 sm:table-cell">
        <div className="h-3.5 w-20 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="hidden pr-4 md:table-cell">
        <div className="h-5 w-16 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="pr-4">
        <div className="ml-auto h-3.5 w-14 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td>
        <div className="ml-auto h-3.5 w-6 animate-pulse rounded-sm bg-surface-raised" />
      </td>
    </tr>
  ));
}

function EmptyResult({
  filter,
  onChange,
}: {
  filter: CatalogFilter;
  onChange: (change: Partial<CatalogFilter>) => void;
}) {
  const view = CATALOG_VIEWS.find((entry) => entry.id === filter.view);
  const query = filter.search.trim();
  const other = filter.searchBy === "name" ? "sku" : "name";
  return (
    <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm">
      {query === "" ? (
        <p className="text-ink-secondary">
          {filter.view === "all"
            ? "No products yet."
            : `No ${view?.label.toLowerCase()} products.`}
        </p>
      ) : (
        <>
          <p className="text-ink">
            No {filter.view === "all" ? "" : `${view?.label.toLowerCase()} `}
            products{" "}
            {filter.searchBy === "sku" ? "have a SKU starting with" : "match"} “
            {query}”.
          </p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              className={secondaryButton}
              onClick={() => onChange({ searchBy: other })}
            >
              Search by {other === "sku" ? "SKU" : "name"} instead
            </button>
            {filter.view !== "all" ? (
              <button
                type="button"
                className={secondaryButton}
                onClick={() => onChange({ view: "all" })}
              >
                Search all statuses
              </button>
            ) : null}
          </div>
        </>
      )}
    </div>
  );
}

function NewProduct({ onClose }: { onClose: () => void }) {
  const command = useCommand();
  const router = useRouter();
  return (
    <section className="rounded-lg border border-border">
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const result = await command.run("product.create", {
            sku: String(data.get("sku")),
            title: String(data.get("title")),
            distributionClass: "unclassified",
            changes: { status: "draft" },
          });
          if (result.ok) router.push(`/products/${result.result.skuId}`);
        }}
      >
        <div className="px-5 pb-4 pt-5">
          <h2 className="font-display text-lg font-semibold">New product</h2>
          <p className="mt-1 font-display text-sm text-ink-secondary">
            It starts as a hidden draft. Price, photo, and categories come next
            on its page.
          </p>
        </div>
        <div className="grid gap-4 px-5 pb-5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)]">
          <Field label="SKU">
            <input
              className={`${inputClass} tabular-nums`}
              name="sku"
              required
              autoFocus
            />
          </Field>
          <Field label="Product name">
            <input className={inputClass} name="title" required />
          </Field>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-3 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
          {command.notice?.tone === "error" ? (
            <p role="alert" className="mr-auto font-medium text-danger">
              {command.notice.text}
            </p>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-md px-3 font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink"
          >
            Cancel
          </button>
          <button className={primaryButton} disabled={command.busy}>
            {command.busy ? "Creating…" : "Create draft"}
          </button>
        </div>
      </form>
    </section>
  );
}
