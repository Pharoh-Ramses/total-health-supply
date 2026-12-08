"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Fragment, useRef, useState } from "react";
import { api } from "@ths/backend/api";
import {
  CategorySearch,
  type CategoryOption,
} from "@/components/category-search";
import {
  Badge,
  Field,
  PageHeader,
  ProductStatusBadge,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import {
  ChipSelect,
  SearchBox,
  Segmented,
  chipClass,
} from "@/components/list-controls";
import { Pager, usePagedQuery, useUrlDraft } from "@/components/paging";
import { SyncPanel } from "@/components/sync-panel";
import { useCommand } from "@/components/use-command";

import {
  CATALOG_MODES,
  CATALOG_VIEWS,
  FACETS,
  FACET_KEYS,
  PAGE_SIZES,
  catalogHref,
  cleared,
  hasRefinements,
  parseCatalogFilter,
  type CatalogFilter,
} from "./catalog-filter";

type SkuResult = FunctionReturnType<typeof api.skus.productsPage>;
type SkuRow = SkuResult["page"][number];
type GroupedResult = FunctionReturnType<typeof api.skus.groupedProductsPage>;
type GroupedRow = GroupedResult["page"][number];

const DISTRIBUTION: Record<SkuRow["distributionClass"], string> = {
  otc: "OTC",
  provider_only: "Provider only",
  restricted: "Restricted: controlled, compounded, or peptide",
  unclassified: "Unclassified",
};

function formatPriceRange(
  min: number | null,
  max: number | null,
): string {
  if (min === null && max === null) return "—";
  if (min === null) return money(max);
  if (max === null || min === max) return money(min);
  return `${money(min)} – ${money(max)}`;
}

export function ProductCatalog() {
  const params = useSearchParams();
  const filter = parseCatalogFilter(Object.fromEntries(params));
  const [draft, setDraft] = useUrlDraft("q");
  const [creating, setCreating] = useState(false);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const categories = useQuery(api.skus.categoryOptions, {});
  const showFlatSkus =
    filter.mode === "skus" ||
    (filter.searchBy === "sku" && filter.search.trim() !== "");

  const queryArgs = {
    view: filter.view,
    search: filter.search,
    searchBy: filter.searchBy,
    website: filter.website ?? undefined,
    stock: filter.stock ?? undefined,
    distribution: filter.distribution ?? undefined,
    photo: filter.photo ?? undefined,
    category: filter.category ?? undefined,
  };

  const groupedList = usePagedQuery(
    api.skus.groupedProductsPage,
    showFlatSkus ? "skip" : queryArgs,
    { size: filter.size, scope: "grouped-products" },
  );
  const flatList = usePagedQuery(
    api.skus.productsPage,
    showFlatSkus ? queryArgs : "skip",
    { size: filter.size, scope: "products" },
  );

  const list = showFlatSkus ? flatList : groupedList;
  const loading = list.status === "loading";
  const top = useRef<HTMLDivElement>(null);

  function update(change: Partial<CatalogFilter>) {
    if (change.search !== undefined) setDraft(change.search);
    const next = { ...filter, search: draft, ...change };
    window.history.replaceState(null, "", catalogHref(next));
  }

  function toggleExpanded(productId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  const empty = list.rows !== undefined && list.rows.length === 0;
  const next = list.status === "ready" ? list.next : null;
  const noun = showFlatSkus
    ? (["SKU", "SKUs"] as const)
    : (["product", "products"] as const);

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

      <div ref={top} className="scroll-mt-6 space-y-3">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Segmented
              label="Catalog mode"
              options={CATALOG_MODES}
              value={filter.mode}
              onChange={(mode) => update({ mode })}
            />
            <Segmented
              label="Product status"
              options={CATALOG_VIEWS}
              value={filter.view}
              onChange={(view) => update({ view })}
            />
          </div>
          <SearchBox filter={{ ...filter, search: draft }} onChange={update} />
        </div>
        <FilterBar filter={filter} categories={categories} onChange={update} />
      </div>

      {!empty ? (
        <div
          aria-busy={loading}
          className={`overflow-x-auto transition-opacity duration-150 ${loading && list.rows ? "opacity-60" : ""}`}
        >
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">
              {showFlatSkus ? "All SKUs" : "Products"}
            </caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2.5 pr-4 font-medium">
                  Product
                </th>
                <th
                  scope="col"
                  className="hidden py-2.5 pr-4 font-medium sm:table-cell"
                >
                  {showFlatSkus ? "SKU" : "SKU / Variants"}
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
              {list.rows === undefined ? (
                <SkeletonRows />
              ) : showFlatSkus ? (
                (flatList.rows ?? []).map((row) => (
                  <ProductRow
                    key={row._id}
                    row={row}
                    showStatus={filter.view === "all"}
                  />
                ))
              ) : (
                (groupedList.rows ?? []).map((row) => (
                  <GroupedProductRow
                    key={row._id}
                    row={row}
                    showStatus={filter.view === "all"}
                    expanded={expanded.has(row._id)}
                    onToggle={() => toggleExpanded(row._id)}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : list.number === 1 && next === null ? (
        <EmptyResult filter={filter} onChange={update} />
      ) : (
        <p className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm text-ink-secondary">
          {next === null
            ? "No more products."
            : "Nothing on this page matched the filters. Next keeps looking further into the catalog."}
        </p>
      )}

      {empty && list.number === 1 && next === null ? null : (
        <Pager list={list} noun={noun} top={top}>
          <PageSize size={filter.size} onSize={(size) => update({ size })} />
        </Pager>
      )}
    </div>
  );
}

function FilterBar({
  filter,
  categories,
  onChange,
}: {
  filter: CatalogFilter;
  categories: CategoryOption[] | undefined;
  onChange: (change: Partial<CatalogFilter>) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Filters"
      className="flex flex-wrap items-center gap-2"
    >
      {FACET_KEYS.map((key) => (
        <ChipSelect
          key={key}
          label={FACETS[key].label}
          options={FACETS[key].options}
          value={filter[key]}
          onChange={(value) => onChange({ [key]: value })}
        />
      ))}
      <CategoryFilter
        value={filter.category}
        options={categories}
        onChange={(category) => onChange({ category })}
      />
      {hasRefinements(filter) ? (
        <button
          type="button"
          onClick={() => onChange(cleared(filter))}
          className="h-9 rounded-md px-2.5 font-display text-sm font-medium text-primary hover:bg-primary-subtle"
        >
          Clear filters
        </button>
      ) : null}
    </div>
  );
}

function CategoryFilter({
  value,
  options,
  onChange,
}: {
  value: string | null;
  options: CategoryOption[] | undefined;
  onChange: (value: string | null) => void;
}) {
  if (value === null) {
    return (
      <CategorySearch
        options={options}
        ariaLabel="Filter by category"
        placeholder="Category"
        onPick={(option) => onChange(option.slug)}
        className="h-9 w-44 rounded-md border border-border bg-bg px-3 hover:border-border-strong"
      />
    );
  }
  const option = options?.find((entry) => entry.slug === value);
  return (
    <span
      className={`${chipClass} border-primary/40 bg-primary-subtle pl-3 pr-1`}
    >
      <span className="text-muted">Category</span>
      <span className="font-medium text-ink">{option?.title ?? value}</span>
      {option?.parent ? (
        <span className="text-xs text-muted">in {option.parent}</span>
      ) : null}
      <button
        type="button"
        onClick={() => onChange(null)}
        aria-label="Remove category filter"
        className="grid size-7 place-items-center rounded-sm text-muted hover:bg-bg hover:text-ink"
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
    </span>
  );
}

function PageSize({
  size,
  onSize,
}: {
  size: CatalogFilter["size"];
  onSize: (size: CatalogFilter["size"]) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-muted">
      Rows per page
      <select
        value={size}
        onChange={(event) => {
          const next = PAGE_SIZES.find(
            (entry) => String(entry) === event.target.value,
          );
          if (next) onSize(next);
        }}
        className="h-9 rounded-md border border-border bg-bg px-2 text-ink"
      >
        {PAGE_SIZES.map((entry) => (
          <option key={entry} value={entry}>
            {entry}
          </option>
        ))}
      </select>
    </label>
  );
}

function Thumbnail({ imageUrl }: { imageUrl: string | null }) {
  if (imageUrl) {
    return (
      <div className="relative size-11 shrink-0 overflow-hidden rounded-sm border border-border bg-white">
        <Image
          unoptimized
          fill
          sizes="44px"
          src={imageUrl}
          alt=""
          loading="lazy"
          className="object-contain p-0.5"
        />
      </div>
    );
  }
  return (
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
  );
}

function GroupedProductRow({
  row,
  showStatus,
  expanded,
  onToggle,
}: {
  row: GroupedRow;
  showStatus: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const multi = row.variantCount > 1;
  const anyListed = row.listedVariantCount > 0;
  const websiteLabel = !anyListed
    ? "Hidden"
    : multi && row.listedVariantCount < row.variantCount
      ? `${row.listedVariantCount} of ${row.variantCount} listed`
      : "On website";

  return (
    <Fragment>
      <tr className="relative border-b border-border hover:bg-surface">
        <td className="py-2.5 pr-4">
          <div className="flex items-center gap-3">
            {multi ? (
              <button
                type="button"
                aria-expanded={expanded}
                aria-label={`${expanded ? "Collapse" : "Expand"} variants for ${row.title}`}
                onClick={onToggle}
                className="relative z-10 grid size-7 shrink-0 place-items-center rounded-sm border border-border bg-bg text-ink-secondary hover:border-border-strong hover:text-ink"
              >
                <svg
                  viewBox="0 0 16 16"
                  className={`size-3.5 transition-transform duration-150 ${expanded ? "rotate-90" : ""}`}
                  aria-hidden="true"
                >
                  <path
                    d="M6 3.5L10.5 8 6 12.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>
            ) : null}
            <Thumbnail imageUrl={row.imageUrl} />
            <div className="min-w-0">
              <Link
                href={`/products/${row.primarySkuId}`}
                className={`line-clamp-2 font-medium text-ink hover:text-primary ${multi ? "" : "after:absolute after:inset-0"}`}
              >
                {row.title}
              </Link>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
                {multi ? (
                  <button
                    type="button"
                    onClick={onToggle}
                    className="relative z-10 inline-flex items-center gap-1 rounded-sm bg-primary-subtle px-1.5 py-0.5 font-medium text-primary hover:underline"
                  >
                    {row.variantCount} variants
                  </button>
                ) : (
                  <span className="tabular-nums sm:hidden">{row.primarySku}</span>
                )}
                {row.brand ? <span>{row.brand}</span> : null}
                <span>{DISTRIBUTION[row.distributionClass]}</span>
                {showStatus || row.status !== "active" ? (
                  <ProductStatusBadge status={row.status} />
                ) : null}
              </div>
            </div>
          </div>
        </td>
        <td className="hidden whitespace-nowrap pr-4 tabular-nums text-ink-secondary sm:table-cell">
          {multi ? `${row.variantCount} SKUs` : row.primarySku}
        </td>
        <td className="hidden pr-4 md:table-cell">
          <span
            className={`inline-flex items-center gap-1.5 whitespace-nowrap ${anyListed ? "text-ink-secondary" : "text-muted"}`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${anyListed ? "bg-accent" : "border border-muted"}`}
            />
            {websiteLabel}
          </span>
        </td>
        <td
          className={`whitespace-nowrap pr-4 text-right tabular-nums ${row.minRetailPrice === null ? "text-muted" : "text-ink"}`}
        >
          {formatPriceRange(row.minRetailPrice, row.maxRetailPrice)}
        </td>
        <td
          className={`text-right tabular-nums ${row.totalAvailable > 0 ? "font-medium text-ink" : "text-muted"}`}
        >
          {row.totalAvailable.toLocaleString()}
        </td>
      </tr>
      {multi && expanded ? (
        <tr className="border-b border-border bg-surface/60">
          <td colSpan={5} className="px-4 py-2 sm:pl-14">
            <ul className="divide-y divide-border/70">
              {row.variants.map((variant) => (
                <li
                  key={variant._id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Link
                      href={`/products/${variant._id}`}
                      className="truncate font-medium text-ink hover:text-primary hover:underline"
                    >
                      {variant.variantLabel}
                    </Link>
                    <span className="shrink-0 tabular-nums text-muted">
                      {variant.sku}
                    </span>
                    {variant.status !== "active" ? (
                      <ProductStatusBadge status={variant.status} />
                    ) : null}
                  </div>
                  <div className="flex shrink-0 items-center gap-4 tabular-nums">
                    <span
                      className={`inline-flex items-center gap-1.5 ${variant.listed ? "text-ink-secondary" : "text-muted"}`}
                    >
                      <span
                        aria-hidden="true"
                        className={`size-1.5 rounded-full ${variant.listed ? "bg-accent" : "border border-muted"}`}
                      />
                      {variant.listed ? "On website" : "Hidden"}
                    </span>
                    <span className="w-16 text-right text-ink">
                      {money(variant.retailPrice)}
                    </span>
                    <span
                      className={`w-12 text-right ${variant.available > 0 ? "font-medium text-ink" : "text-muted"}`}
                    >
                      {variant.available.toLocaleString()}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
            {row.hasMoreVariants ? (
              <div className="border-t border-border/70 pt-2 text-xs">
                <Link
                  href={`/products/${row.primarySkuId}`}
                  className={linkClass}
                >
                  View all {row.variantCount} variants
                </Link>
              </div>
            ) : null}
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}

function ProductRow({ row, showStatus }: { row: SkuRow; showStatus: boolean }) {
  return (
    <tr className="relative border-b border-border hover:bg-surface">
      <td className="py-2.5 pr-4">
        <div className="flex items-center gap-3">
          <Thumbnail imageUrl={row.imageUrl} />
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
          className={`inline-flex items-center gap-1.5 whitespace-nowrap ${row.listed ? "text-ink-secondary" : "text-muted"}`}
        >
          <span
            aria-hidden="true"
            className={`size-1.5 rounded-full ${row.listed ? "bg-accent" : "border border-muted"}`}
          />
          {row.listed ? "On website" : "Hidden"}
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
  const refined = hasRefinements(filter);
  const other = filter.searchBy === "name" ? "sku" : "name";
  const scope = filter.view === "all" ? "" : `${view?.label.toLowerCase()} `;
  return (
    <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm">
      <p className="text-ink">
        {query === ""
          ? `No ${scope}products${refined ? " match these filters" : ""}.`
          : `No ${scope}products ${filter.searchBy === "sku" ? "have a SKU starting with" : "match"} “${query}”${refined ? " with these filters" : ""}.`}
      </p>
      <div className="mt-3 flex flex-wrap justify-center gap-2">
        {refined ? (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => onChange(cleared(filter))}
          >
            Clear filters
          </button>
        ) : null}
        {query !== "" ? (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => onChange({ searchBy: other })}
          >
            Search by {other === "sku" ? "SKU" : "name"} instead
          </button>
        ) : null}
        {filter.view !== "all" && (query !== "" || refined) ? (
          <button
            type="button"
            className={secondaryButton}
            onClick={() => onChange({ view: "all" })}
          >
            Include all statuses
          </button>
        ) : null}
      </div>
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
