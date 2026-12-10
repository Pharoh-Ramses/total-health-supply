"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, useMemo, useRef, useState, type FormEvent } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import {
  CategorySearch,
  type CategoryOption,
} from "@/components/category-search";
import {
  ChipSelect,
  SearchBox,
  Segmented,
  chipClass,
} from "@/components/list-controls";
import { Pager, usePagedQuery, useUrlDraft } from "@/components/paging";
import { CardNotice, Panel, SaveBar } from "@/components/panels";
import {
  Badge,
  ProductStatusBadge,
  inputClass,
  linkClass,
  money,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import {
  formatOfferReason,
  formatPriceRange,
  isBlockedOfferReason,
  type CatalogRule,
} from "@/lib/storefront-format";
import { SKU_CLASS_LABELS } from "@/lib/sku-class";
import type { StorefrontWorkspaceData } from "./types";

type CatalogPageRow = FunctionReturnType<
  typeof api.storefronts.catalogSelectionPage
>["page"][number];
type VariantRow = FunctionReturnType<
  typeof api.storefronts.productVariantsForSelection
>[number];
type OfferFilter = "all" | "offered" | "not_offered" | "overridden";
type DistributionFilter =
  | "otc"
  | "provider_only"
  | "restricted"
  | "unclassified";

const CATALOG_RULE_MODES: ReadonlyArray<{
  kind: CatalogRule["kind"];
  title: string;
  description: string;
}> = [
  {
    kind: "all",
    title: "All eligible products",
    description:
      "Offer every active product that matches OTC and provider-only eligibility.",
  },
  {
    kind: "filtered",
    title: "Filtered by brands & categories",
    description:
      "Offer eligible products matching your selected brands and categories.",
  },
  {
    kind: "curated",
    title: "Curated selection only",
    description:
      "Start empty and offer only products or variants explicitly included below.",
  },
];

const OFFER_FILTER_OPTIONS: ReadonlyArray<{ id: OfferFilter; label: string }> =
  [
    { id: "all", label: "All" },
    { id: "offered", label: "Offered" },
    { id: "not_offered", label: "Not offered" },
    { id: "overridden", label: "Overridden" },
  ];

const DISTRIBUTION_OPTIONS: ReadonlyArray<{
  id: DistributionFilter;
  label: string;
}> = [
  { id: "otc", label: "OTC" },
  { id: "provider_only", label: "Provider only" },
  { id: "restricted", label: "Restricted" },
  { id: "unclassified", label: "Unclassified" },
];

function sortedUnique(slugs: readonly string[]): string[] {
  return [...new Set(slugs)].sort((a, b) => a.localeCompare(b));
}

function sameSlugList(a: readonly string[], b: readonly string[]): boolean {
  const left = sortedUnique(a);
  const right = sortedUnique(b);
  return (
    left.length === right.length && left.every((value, i) => value === right[i])
  );
}

export function CatalogTab({ data }: { data: StorefrontWorkspaceData }) {
  return (
    <div className="space-y-6">
      <BaseCatalogRulePanel data={data} />
      <CatalogSelectionPanel data={data} />
    </div>
  );
}

function BaseCatalogRulePanel({ data }: { data: StorefrontWorkspaceData }) {
  const command = useCommand();
  const savedKey = JSON.stringify(data.client.catalogRule);
  return (
    <Panel
      title="Base catalog rule"
      description="Sets the baseline catalog before product-level or variant-level overrides are applied."
    >
      <BaseCatalogRuleForm key={savedKey} data={data} command={command} />
    </Panel>
  );
}

function BaseCatalogRuleForm({
  data,
  command,
}: {
  data: StorefrontWorkspaceData;
  command: ReturnType<typeof useCommand>;
}) {
  const saved = data.client.catalogRule;
  const savedBrands = saved.kind === "filtered" ? saved.brandSlugs : [];
  const savedCategories = saved.kind === "filtered" ? saved.categorySlugs : [];

  const [kind, setKind] = useState<CatalogRule["kind"]>(saved.kind);
  const [brandSlugs, setBrandSlugs] = useState<string[]>(savedBrands);
  const [categorySlugs, setCategorySlugs] = useState<string[]>(savedCategories);

  const dirty =
    kind !== saved.kind ||
    (kind === "filtered" &&
      (!sameSlugList(brandSlugs, savedBrands) ||
        !sameSlugList(categorySlugs, savedCategories)));

  function onReset() {
    setKind(saved.kind);
    setBrandSlugs(savedBrands);
    setCategorySlugs(savedCategories);
    command.setNotice(null);
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const catalogRule: CatalogRule =
      kind === "filtered"
        ? {
            kind: "filtered",
            brandSlugs: sortedUnique(brandSlugs),
            categorySlugs: sortedUnique(categorySlugs),
          }
        : { kind };

    await command.run(
      "storefront.setCatalogRule",
      {
        storefrontId: data.storefront._id,
        catalogRule,
      },
      () => "Catalog rule saved. Syncing storefront listings.",
    );
  }

  const brandItems = useMemo(
    () =>
      data.brandOptions.map((option) => ({
        slug: option.slug,
        title: option.title,
        subtitle: null,
        count: option.productCount,
      })),
    [data.brandOptions],
  );
  const categoryItems = useMemo(
    () =>
      data.categoryOptions.map((option) => ({
        slug: option.slug,
        title: option.title,
        subtitle: option.parent,
        count: option.productCount,
      })),
    [data.categoryOptions],
  );

  return (
    <form onSubmit={onSubmit} onReset={onReset}>
      <div className="space-y-4 px-5 pb-5">
        <fieldset className="grid gap-3 md:grid-cols-3">
          <legend className="sr-only">Catalog rule mode</legend>
          {CATALOG_RULE_MODES.map((mode) => {
            const selected = kind === mode.kind;
            return (
              <label
                key={mode.kind}
                className={[
                  "cursor-pointer rounded-md border p-3.5 font-display transition-colors",
                  selected
                    ? "border-primary bg-primary-subtle/50"
                    : "border-border bg-bg hover:bg-surface",
                ].join(" ")}
              >
                <span className="flex items-start gap-2.5">
                  <input
                    type="radio"
                    name="catalogRuleKind"
                    value={mode.kind}
                    checked={selected}
                    onChange={() => setKind(mode.kind)}
                    className="mt-0.5 size-4 accent-primary"
                  />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-ink">
                      {mode.title}
                    </span>
                    <span className="mt-1 block text-xs text-ink-secondary">
                      {mode.description}
                    </span>
                  </span>
                </span>
              </label>
            );
          })}
        </fieldset>

        {kind === "filtered" ? (
          <div className="space-y-3 pt-1">
            {brandSlugs.length === 0 && categorySlugs.length === 0 ? (
              <p className="rounded-md border border-border bg-warning-bg px-3.5 py-2 font-display text-xs text-warning-ink">
                Select at least one brand or category. With both empty, only
                products explicitly included by override are offered.
              </p>
            ) : null}
            <div className="grid gap-4 lg:grid-cols-2">
              <TaxonomyMultiSelect
                label="Brands"
                placeholder="Search brands…"
                options={brandItems}
                selected={brandSlugs}
                onChange={setBrandSlugs}
              />
              <TaxonomyMultiSelect
                label="Categories"
                placeholder="Search categories…"
                options={categoryItems}
                selected={categorySlugs}
                onChange={setCategorySlugs}
              />
            </div>
          </div>
        ) : null}
      </div>

      <SaveBar
        label="Save catalog rule"
        dirty={dirty}
        busy={command.busy}
        notice={command.notice}
        disabled={false}
      />
    </form>
  );
}

type TaxonomyOption = {
  slug: string;
  title: string;
  subtitle: string | null;
  count: number;
};

function TaxonomyMultiSelect({
  label,
  placeholder,
  options,
  selected,
  onChange,
}: {
  label: string;
  placeholder: string;
  options: readonly TaxonomyOption[];
  selected: string[];
  onChange: (slugs: string[]) => void;
}) {
  const [search, setSearch] = useState("");
  const selectedSet = useMemo(() => new Set(selected), [selected]);
  const bySlug = useMemo(
    () => new Map(options.map((option) => [option.slug, option])),
    [options],
  );
  const needle = search.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (needle === "") return options;
    return options.filter((option) =>
      `${option.title} ${option.subtitle ?? ""} ${option.slug}`
        .toLowerCase()
        .includes(needle),
    );
  }, [needle, options]);

  function toggle(slug: string) {
    if (selectedSet.has(slug)) {
      onChange(selected.filter((entry) => entry !== slug));
    } else {
      onChange([...selected, slug]);
    }
  }

  return (
    <div className="rounded-md border border-border bg-bg p-3.5 font-display text-sm">
      <div className="flex items-baseline justify-between gap-2">
        <span className="font-medium text-ink">{label}</span>
        <div className="flex items-center gap-2 text-xs">
          <span className="tabular-nums text-muted">
            {selected.length} selected
          </span>
          {selected.length > 0 ? (
            <button
              type="button"
              onClick={() => onChange([])}
              className="font-medium text-primary hover:underline"
            >
              Clear
            </button>
          ) : null}
        </div>
      </div>

      {selected.length > 0 ? (
        <ul
          className="mt-2.5 flex flex-wrap gap-1.5"
          aria-label={`Selected ${label.toLowerCase()}`}
        >
          {selected.map((slug) => {
            const option = bySlug.get(slug);
            return (
              <li
                key={slug}
                className="inline-flex items-center gap-1 rounded-sm border border-border bg-surface py-0.5 pl-2 pr-1 text-xs"
              >
                <span className="text-ink">{option?.title ?? slug}</span>
                <button
                  type="button"
                  onClick={() => toggle(slug)}
                  aria-label={`Remove ${option?.title ?? slug}`}
                  className="grid size-5 place-items-center rounded-sm text-muted hover:bg-surface-raised hover:text-ink"
                >
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}

      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`${inputClass} mt-2.5 h-9`}
      />

      <div className="wms-scroll mt-2 max-h-48 overflow-y-auto rounded-sm border border-border">
        {filtered.length === 0 ? (
          <p className="px-3 py-4 text-center text-xs text-muted">
            No {label.toLowerCase()} match “{search.trim()}”.
          </p>
        ) : (
          <ul className="divide-y divide-border/70">
            {filtered.map((option) => {
              const checked = selectedSet.has(option.slug);
              return (
                <li key={option.slug}>
                  <label
                    className={[
                      "flex cursor-pointer items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-surface",
                      checked ? "bg-primary-subtle/40" : "",
                    ].join(" ")}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggle(option.slug)}
                        className="size-3.5 shrink-0 accent-primary"
                      />
                      <span className="truncate text-ink">{option.title}</span>
                      {option.subtitle ? (
                        <span className="truncate text-muted">
                          in {option.subtitle}
                        </span>
                      ) : null}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted">
                      {option.count.toLocaleString()}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function parseOfferFilter(raw: string | null): OfferFilter {
  return raw === "offered" || raw === "not_offered" || raw === "overridden"
    ? raw
    : "all";
}

function parseDistribution(raw: string | null): DistributionFilter | null {
  return DISTRIBUTION_OPTIONS.find((option) => option.id === raw)?.id ?? null;
}

function CatalogSelectionPanel({ data }: { data: StorefrontWorkspaceData }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const [draft, setDraft] = useUrlDraft("cq");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [pendingKey, setPendingKey] = useState<string | null>(null);
  const command = useCommand();
  const top = useRef<HTMLDivElement>(null);

  const search = params.get("cq") ?? "";
  const brand = params.get("brand") || null;
  const category = params.get("cat") || null;
  const distribution = parseDistribution(params.get("dist"));
  const offer = parseOfferFilter(params.get("offer"));

  const queryArgs = {
    storefrontId: data.storefront._id,
    search: search.trim() || undefined,
    brand: brand ?? undefined,
    category: category ?? undefined,
    distribution: distribution ?? undefined,
    offer,
  };

  const list = usePagedQuery(api.storefronts.catalogSelectionPage, queryArgs, {
    size: 25,
    key: "catalogAfter",
    scope: JSON.stringify(queryArgs),
  });

  function updateFilters(
    change: Partial<{
      search: string;
      brand: string | null;
      category: string | null;
      distribution: DistributionFilter | null;
      offer: OfferFilter;
    }>,
  ) {
    const nextSearch = change.search !== undefined ? change.search : draft;
    if (change.search !== undefined) setDraft(change.search);
    const nextBrand = change.brand !== undefined ? change.brand : brand;
    const nextCategory =
      change.category !== undefined ? change.category : category;
    const nextDistribution =
      change.distribution !== undefined ? change.distribution : distribution;
    const nextOffer = change.offer !== undefined ? change.offer : offer;

    const next = new URLSearchParams();
    next.set("tab", "catalog");
    if (nextSearch.trim() !== "") next.set("cq", nextSearch);
    if (nextBrand) next.set("brand", nextBrand);
    if (nextCategory) next.set("cat", nextCategory);
    if (nextDistribution) next.set("dist", nextDistribution);
    if (nextOffer !== "all") next.set("offer", nextOffer);
    window.history.replaceState(null, "", `${pathname}?${next.toString()}`);
  }

  function clearFilters() {
    updateFilters({
      search: "",
      brand: null,
      category: null,
      distribution: null,
      offer: "all",
    });
  }

  function toggleExpanded(productId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  async function setProductOverride(
    productId: Id<"products">,
    decision: "include" | "exclude" | null,
    title: string,
  ) {
    setPendingKey(productId);
    try {
      await command.run(
        "storefront.setCatalogOverride",
        {
          storefrontId: data.storefront._id,
          targetKind: "product",
          productId,
          decision,
        },
        () =>
          decision === null
            ? `Reset ${title} to base catalog rule.`
            : decision === "include"
              ? `Included ${title}.`
              : `Excluded ${title}.`,
      );
    } finally {
      setPendingKey(null);
    }
  }

  const brandSelectOptions = useMemo(
    () =>
      data.brandOptions.map((option) => ({
        id: option.slug,
        label: option.title,
      })),
    [data.brandOptions],
  );
  const categoryOptions: CategoryOption[] = data.categoryOptions;

  const hasFilters =
    search.trim() !== "" ||
    brand !== null ||
    category !== null ||
    distribution !== null ||
    offer !== "all";
  const loading = list.status === "loading";
  const empty = list.rows !== undefined && list.rows.length === 0;
  const next = list.status === "ready" ? list.next : null;

  return (
    <Panel
      title="Products & variant overrides"
      description="Inspect which products are offered under the base rule and override individual products or leaf variants."
    >
      <div ref={top} className="scroll-mt-6 space-y-3 px-5 pb-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Segmented
            label="Offer status"
            value={offer}
            options={OFFER_FILTER_OPTIONS}
            onChange={(value) => updateFilters({ offer: value })}
          />
          <SearchBox
            filter={{ search: draft }}
            onChange={(change) => updateFilters({ search: change.search ?? "" })}
            label="Search product names"
          />
        </div>

        <div
          role="group"
          aria-label="Catalog filters"
          className="flex flex-wrap items-center gap-2"
        >
          <ChipSelect
            label="Brand"
            value={brand}
            options={brandSelectOptions}
            onChange={(value) => updateFilters({ brand: value })}
          />
          <CatalogCategoryFilter
            value={category}
            options={categoryOptions}
            onChange={(value) => updateFilters({ category: value })}
          />
          <ChipSelect
            label="Distribution"
            value={distribution}
            options={DISTRIBUTION_OPTIONS}
            onChange={(value) => updateFilters({ distribution: value })}
          />
          {hasFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="h-9 rounded-md px-2.5 font-display text-sm font-medium text-primary hover:bg-primary-subtle"
            >
              Clear filters
            </button>
          ) : null}
        </div>

        <CardNotice notice={command.notice} inline />
      </div>

      {!empty ? (
        <div
          aria-busy={loading}
          className={`overflow-x-auto px-5 pb-2 transition-opacity duration-150 ${loading && list.rows ? "opacity-60" : ""}`}
        >
          <table className="w-full text-left font-display text-sm">
            <caption className="sr-only">Storefront product selection</caption>
            <thead className="border-b border-border text-xs text-muted">
              <tr>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Product
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Offered / listed
                </th>
                <th
                  scope="col"
                  className="hidden py-2 pr-4 text-right font-medium md:table-cell"
                >
                  Price
                </th>
                <th scope="col" className="py-2 pr-4 font-medium">
                  Override
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {list.rows === undefined ? (
                <CatalogSkeletonRows />
              ) : (
                list.rows.map((row) => (
                  <CatalogProductRow
                    key={row._id}
                    storefrontId={data.storefront._id}
                    row={row}
                    expanded={expanded.has(row._id)}
                    pending={pendingKey === row._id}
                    onToggleVariants={() => toggleExpanded(row._id)}
                    onOverride={(decision) =>
                      void setProductOverride(row._id, decision, row.title)
                    }
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : list.number === 1 && next === null ? (
        <div className="px-5 pb-5">
          <div className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm">
            <p className="text-ink">No products match the current filters.</p>
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className={`${secondaryButton} mt-3`}
              >
                Clear filters
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="px-5 pb-5">
          <p className="rounded-lg border border-dashed border-border px-6 py-10 text-center font-display text-sm text-ink-secondary">
            {next === null
              ? "No more products."
              : "Nothing on this page matched the filters. Next keeps looking further into the catalog."}
          </p>
        </div>
      )}

      <div className="px-5 pb-4 pt-2 empty:hidden">
        <Pager list={list} noun={["product", "products"]} top={top} />
      </div>
    </Panel>
  );
}

function CatalogCategoryFilter({
  value,
  options,
  onChange,
}: {
  value: string | null;
  options: CategoryOption[];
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
  const option = options.find((entry) => entry.slug === value);
  return (
    <span
      className={`${chipClass} border-primary/40 bg-primary-subtle pl-3 pr-1`}
    >
      <span className="text-muted">Category</span>
      <span className="font-medium text-ink">{option?.title ?? value}</span>
      <button
        type="button"
        onClick={() => onChange(null)}
        aria-label="Remove category filter"
        className="grid size-7 place-items-center rounded-sm text-muted hover:bg-bg hover:text-ink"
      >
        ×
      </button>
    </span>
  );
}

const smallActionButton =
  "inline-flex h-8 items-center rounded-md border border-border bg-bg px-2.5 font-display text-xs font-medium text-ink hover:bg-surface disabled:opacity-50";

function CatalogProductRow({
  storefrontId,
  row,
  expanded,
  pending,
  onToggleVariants,
  onOverride,
}: {
  storefrontId: Id<"storefronts">;
  row: CatalogPageRow;
  expanded: boolean;
  pending: boolean;
  onToggleVariants: () => void;
  onOverride: (decision: "include" | "exclude" | null) => void;
}) {
  const multi = row.variantCount > 1;
  const statusTone =
    row.effectiveStatus === "offered"
      ? "positive"
      : row.effectiveStatus === "partial"
        ? "info"
        : row.effectiveStatus === "blocked"
          ? "caution"
          : "neutral";
  const statusLabel =
    row.effectiveStatus === "offered"
      ? "Offered"
      : row.effectiveStatus === "partial"
        ? "Partial"
        : row.effectiveStatus === "blocked"
          ? "Blocked"
          : "Not offered";

  return (
    <Fragment>
      <tr className="border-b border-border hover:bg-surface/60">
        <td className="py-3 pr-4">
          <div className="min-w-0">
            <p className="font-medium text-ink">{row.title}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
              {row.brand ? <span>{row.brand}</span> : null}
              <span>{SKU_CLASS_LABELS[row.distributionClass]}</span>
              {row.status !== "active" ? (
                <ProductStatusBadge status={row.status} />
              ) : null}
              {multi ? (
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={onToggleVariants}
                  className="inline-flex items-center gap-1 rounded-sm bg-primary-subtle px-2 py-0.5 font-medium text-primary hover:underline"
                >
                  {expanded ? "Hide" : "Variants"} ({row.variantCount})
                </button>
              ) : null}
            </div>
          </div>
        </td>
        <td className="whitespace-nowrap py-3 pr-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={statusTone}>{statusLabel}</Badge>
            <span className="tabular-nums text-xs text-ink-secondary">
              {row.offeredVariantCount} / {row.variantCount} offered
            </span>
          </div>
          <span className="mt-0.5 block text-xs tabular-nums text-muted">
            {row.listedVariantCount} listed
          </span>
        </td>
        <td className="hidden whitespace-nowrap py-3 pr-4 text-right tabular-nums text-ink md:table-cell">
          {formatPriceRange(row.minPrice, row.maxPrice)}
        </td>
        <td className="py-3 pr-4">
          <div className="flex flex-wrap gap-1">
            {row.productOverride === "include" ? (
              <Badge tone="positive">Included</Badge>
            ) : row.productOverride === "exclude" ? (
              <Badge tone="critical">Excluded</Badge>
            ) : (
              <Badge tone="neutral">Rule</Badge>
            )}
            {row.hasSkuOverrides ? (
              <Badge tone="info">Variant overrides</Badge>
            ) : null}
          </div>
        </td>
        <td className="whitespace-nowrap py-3 text-right">
          <div className="inline-flex flex-wrap justify-end gap-1.5">
            <button
              type="button"
              disabled={pending || row.productOverride === "include"}
              onClick={() => onOverride("include")}
              className={smallActionButton}
            >
              Include
            </button>
            <button
              type="button"
              disabled={pending || row.productOverride === "exclude"}
              onClick={() => onOverride("exclude")}
              className={smallActionButton}
            >
              Exclude
            </button>
            {row.productOverride !== null ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => onOverride(null)}
                className="inline-flex h-8 items-center rounded-md px-2 font-display text-xs font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-50"
              >
                Reset
              </button>
            ) : null}
          </div>
        </td>
      </tr>
      {multi && expanded ? (
        <tr className="border-b border-border bg-surface/50">
          <td colSpan={5} className="px-4 py-3 sm:px-6">
            <ProductVariantsSubpanel
              storefrontId={storefrontId}
              productId={row._id}
            />
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}

function ProductVariantsSubpanel({
  storefrontId,
  productId,
}: {
  storefrontId: Id<"storefronts">;
  productId: Id<"products">;
}) {
  const variants = useQuery(api.storefronts.productVariantsForSelection, {
    storefrontId,
    productId,
  });
  const command = useCommand();
  const [pendingSkuId, setPendingSkuId] = useState<Id<"skus"> | null>(null);

  async function setVariantOverride(
    variant: VariantRow,
    decision: "include" | "exclude" | null,
  ) {
    setPendingSkuId(variant.skuId);
    try {
      await command.run(
        "storefront.setCatalogOverride",
        {
          storefrontId,
          targetKind: "sku",
          skuId: variant.skuId,
          decision,
        },
        () =>
          decision === null
            ? `Reset ${variant.sku} to inherit product/rule decision.`
            : decision === "include"
              ? `Included ${variant.sku}.`
              : `Excluded ${variant.sku}.`,
      );
    } finally {
      setPendingSkuId(null);
    }
  }

  if (variants === undefined) {
    return (
      <p className="font-display text-xs text-muted">Loading variants…</p>
    );
  }
  if (variants.length === 0) {
    return (
      <p className="font-display text-xs text-muted">
        No active variants found for this product.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      <CardNotice notice={command.notice} inline />
      <div className="overflow-x-auto">
        <table className="w-full text-left font-display text-xs">
          <thead className="border-b border-border text-muted">
            <tr>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                Variant / SKU
              </th>
              <th scope="col" className="py-1.5 pr-3 text-right font-medium">
                Cost
              </th>
              <th scope="col" className="py-1.5 pr-3 text-right font-medium">
                Retail
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                Status
              </th>
              <th scope="col" className="py-1.5 pr-3 font-medium">
                Override
              </th>
              <th scope="col" className="py-1.5 text-right font-medium">
                Actions
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/70">
            {variants.map((variant) => {
              const blocked = isBlockedOfferReason(variant.offerReason);
              const pending = pendingSkuId === variant.skuId;
              return (
                <tr key={variant.skuId}>
                  <td className="py-2 pr-3">
                    <Link
                      href={`/products/${variant.skuId}`}
                      className={`${linkClass} font-medium`}
                    >
                      {variant.variantLabel}
                    </Link>
                    <span className="ml-2 tabular-nums text-muted">
                      {variant.sku}
                    </span>
                    <span className="ml-2 text-muted">
                      · {SKU_CLASS_LABELS[variant.distributionClass]}
                    </span>
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-ink-secondary">
                    {money(variant.cost)}
                  </td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right tabular-nums text-ink">
                    {variant.retailPrice !== null && variant.retailPrice > 0
                      ? money(variant.retailPrice)
                      : "—"}
                  </td>
                  <td className="py-2 pr-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge tone={variant.listed ? "positive" : "neutral"}>
                        {variant.listed ? "Listed" : "Not listed"}
                      </Badge>
                      {blocked ? (
                        <Badge tone="caution">
                          {formatOfferReason(variant.offerReason)}
                        </Badge>
                      ) : variant.offered && !variant.listed ? (
                        <span className="text-muted">Needs retail price</span>
                      ) : null}
                    </div>
                  </td>
                  <td className="py-2 pr-3">
                    {variant.skuOverride === "include" ? (
                      <Badge tone="positive">Included</Badge>
                    ) : variant.skuOverride === "exclude" ? (
                      <Badge tone="critical">Excluded</Badge>
                    ) : (
                      <Badge tone="neutral">Inherited</Badge>
                    )}
                  </td>
                  <td className="whitespace-nowrap py-2 text-right">
                    <div className="inline-flex gap-1">
                      <button
                        type="button"
                        disabled={pending || variant.skuOverride === "include"}
                        onClick={() => void setVariantOverride(variant, "include")}
                        className={smallActionButton}
                      >
                        Include
                      </button>
                      <button
                        type="button"
                        disabled={pending || variant.skuOverride === "exclude"}
                        onClick={() => void setVariantOverride(variant, "exclude")}
                        className={smallActionButton}
                      >
                        Exclude
                      </button>
                      {variant.skuOverride !== null ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => void setVariantOverride(variant, null)}
                          className="inline-flex h-8 items-center rounded-md px-2 font-display text-xs font-medium text-ink-secondary hover:bg-surface-raised hover:text-ink disabled:opacity-50"
                        >
                          Reset
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function CatalogSkeletonRows() {
  return Array.from({ length: 6 }, (_, index) => (
    <tr key={index} className="border-b border-border" aria-hidden="true">
      <td className="py-3 pr-4">
        <div className="animate-pulse space-y-1.5">
          <div className="h-3.5 w-56 rounded-sm bg-surface-raised" />
          <div className="h-3 w-32 rounded-sm bg-surface" />
        </div>
      </td>
      <td className="pr-4">
        <div className="h-4 w-28 animate-pulse rounded-sm bg-surface" />
      </td>
      <td className="hidden pr-4 md:table-cell">
        <div className="ml-auto h-3.5 w-16 animate-pulse rounded-sm bg-surface-raised" />
      </td>
      <td className="pr-4">
        <div className="h-5 w-16 animate-pulse rounded-sm bg-surface" />
      </td>
      <td>
        <div className="ml-auto h-7 w-28 animate-pulse rounded-sm bg-surface" />
      </td>
    </tr>
  ));
}
