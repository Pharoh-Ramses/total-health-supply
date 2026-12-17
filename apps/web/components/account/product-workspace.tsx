"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { addToCartAction } from "@/app/actions/cart";
import { AccountIcon } from "@/components/account/account-icon";
import { ProductImage } from "@/components/product-card";
import { AddProductsSearch } from "@/components/saved-products/add-products-search";
import { useSavedProducts } from "@/components/saved-products/saved-products-provider";
import { Button } from "@/components/ui/button";
import { ZoneLink } from "@/components/zone-link";
import { Input } from "@/components/ui/input";
import { RequestPricing } from "@/components/welcome/request-pricing";
import type { AccountCatalog } from "@/lib/commerce/account";
import { formatPrice } from "@/lib/utils";

type ProductFilter = "all" | "saved" | "negotiated" | "requested" | "unpriced";
type CatalogRow = AccountCatalog["rows"][number];
const filters: Array<{ id: ProductFilter; label: string }> = [
  { id: "all", label: "All products" },
  { id: "saved", label: "Saved" },
  { id: "negotiated", label: "Negotiated" },
  { id: "requested", label: "In review" },
  { id: "unpriced", label: "Needs pricing" },
];

export function ProductWorkspace({
  catalog,
  canEditPractice = true,
}: {
  catalog: AccountCatalog;
  canEditPractice?: boolean;
}) {
  const router = useRouter();
  const searchId = useId();
  const [query, setQuery] = useState("");
  const searchParams = useSearchParams();
  const filter =
    filters.find((item) => item.id === searchParams.get("filter"))?.id ?? "all";
  const declined = catalog.pricing === "declined";
  const request = catalog.request;
  let pricingHeading = "Practice pricing";
  let pricingMessage = "Save the products your practice uses, then send your list to our team for negotiated pricing.";
  if (declined) {
    pricingHeading = "Practice pricing paused";
    pricingMessage = "Requesting pricing and saving new products are paused while your membership is declined. Update your practice details to reapply or contact customer care.";
  } else if (request?.status === "open") {
    pricingHeading = "Pricing request in review";
    const products = request.skuCount === 1 ? "product" : "products";
    const date = new Date(request.requestedAt).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    pricingMessage = `Our team is reviewing your request for ${request.skuCount} ${products}, sent ${date}.`;
  } else if (request?.status === "closed") {
    pricingHeading = "Pricing review complete";
    pricingMessage = catalog.pricing === "approved"
      ? "See your practice’s prices below and add products to your cart when you’re ready to order."
      : "Your negotiated prices will apply once your practice is approved.";
  }
  const savedCount = catalog.rows.filter((row) => row.saved).length;
  const unpriced = catalog.rows.filter(
    (row) => row.saved && row.price.kind === "none",
  ).length;
  const shown = catalog.rows.filter((row) => {
    const matchesFilter =
      filter === "all" ||
      (filter === "saved"
        ? row.saved
        : filter === "unpriced"
          ? row.saved && row.price.kind === "none"
          : row.price.kind === filter);
    return (
      matchesFilter &&
      `${row.title} ${row.sku}`
        .toLowerCase()
        .includes(query.trim().toLowerCase())
    );
  });

  function changeFilter(next: ProductFilter) {
    const url = new URL(window.location.href);
    if (next === "all") url.searchParams.delete("filter");
    else url.searchParams.set("filter", next);
    window.history.replaceState(null, "", url);
  }

  return (
    <div className="space-y-6">
      <section
        className="flex flex-col gap-5 rounded-xl border border-border bg-bg p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between"
        aria-labelledby="pricing-heading"
      >
        <div className="max-w-xl">
          <h2 id="pricing-heading" className="text-base font-semibold">
            {pricingHeading}
          </h2>
          <p className="mt-2 text-sm leading-6 text-ink-secondary">
            {pricingMessage}
          </p>
          {catalog.pricing === "pending" && request?.status !== "closed" ? (
            <p className="mt-2 text-xs leading-5 text-muted">
              You can request pricing now while your membership is in review.
              Negotiated prices apply once approved.
            </p>
          ) : null}
        </div>
        <div className="shrink-0">
          {declined ? (
            <div className="flex flex-wrap items-center gap-3">
              {canEditPractice ? (
                <Link
                  href="/welcome?edit=1"
                  className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-bg transition-colors hover:bg-primary-hover"
                >
                  Update practice details
                </Link>
              ) : null}
              <ZoneLink
                href="/contact"
                className="inline-flex min-h-11 items-center rounded-lg border border-border px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface"
              >
                Contact customer care
              </ZoneLink>
            </div>
          ) : unpriced > 0 ? (
            <RequestPricing count={savedCount} />
          ) : (
            <a
              href="#add-products"
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border px-4 text-sm font-semibold transition-colors hover:bg-surface"
            >
              <AccountIcon name="products" /> Add products
            </a>
          )}
        </div>
      </section>
      <section
        className="overflow-hidden rounded-xl border border-border bg-bg"
        aria-labelledby="product-list-heading"
      >
        <div className="flex flex-col gap-4 border-b border-border p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 id="product-list-heading" className="text-base font-semibold">
              Your product list
            </h2>
            <p className="mt-1 text-xs text-muted">
              {catalog.rows.length}{" "}
              {catalog.rows.length === 1 ? "product" : "products"} across saved
              supplies and practice pricing.
            </p>
          </div>
          <div className="w-full lg:max-w-xs">
            <label htmlFor={searchId} className="sr-only">
              Filter your product list by name or SKU
            </label>
            <Input
              id={searchId}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter your list by name or SKU"
            />
          </div>
        </div>
        <div
          className="flex flex-wrap gap-1 border-b border-border px-4 py-2"
          role="group"
          aria-label="Filter products by pricing status"
        >
          {filters.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => changeFilter(item.id)}
              className={`min-h-11 rounded-md px-3 text-xs font-medium transition-colors ${filter === item.id ? "bg-primary-subtle text-primary" : "text-ink-secondary hover:bg-surface hover:text-ink"}`}
            >
              {item.label}
            </button>
          ))}
        </div>
        {shown.length ? (
          <ul className="divide-y divide-border">
            {shown.map((row) => (
              <ProductRow
                key={row.skuId}
                row={row}
                declined={declined}
                onChanged={() => router.refresh()}
              />
            ))}
          </ul>
        ) : (
          <div className="px-6 py-12 text-center">
            <AccountIcon
              name="products"
              className="mx-auto size-8 text-muted"
            />
            <h3 className="mt-4 text-sm font-semibold">
              {catalog.rows.length
                ? "No products match this view"
                : "Build your practice's product list"}
            </h3>
            <p className="mt-2 text-sm leading-6 text-ink-secondary">
              {catalog.rows.length
                ? "Try a different filter or search term."
                : declined
                  ? "Update your practice details to reapply or contact customer care before adding products."
                  : "Search below to save the supplies you buy and request your practice's prices."}
            </p>
            {catalog.rows.length ? (
              <button
                type="button"
                className="mt-3 min-h-11 text-sm font-semibold text-primary hover:underline"
                onClick={() => {
                  setQuery("");
                  changeFilter("all");
                }}
              >
                Show all products
              </button>
            ) : null}
          </div>
        )}
      </section>
      {!declined ? (
        <div className="rounded-xl border border-border bg-bg p-5 sm:p-6">
          <AddProductsSearch onSaved={() => router.refresh()} />
        </div>
      ) : null}
    </div>
  );
}

function ProductRow({
  row,
  declined,
  onChanged,
}: {
  row: CatalogRow;
  declined: boolean;
  onChanged: () => void;
}) {
  const { ready, toggle } = useSavedProducts();
  const [pending, startTransition] = useTransition();
  const [failure, setFailure] = useState<string | null>(null);

  function changeSaved() {
    setFailure(null);
    startTransition(async () => {
      try {
        const saved = await toggle({
          _id: row.skuId,
          slug: row.slug ?? "",
          title: row.title,
          sku: row.sku,
          imageUrl: row.image,
        });
        if (saved) onChanged();
        else setFailure("Could not update this product. Try again.");
      } catch {
        setFailure("Could not update this product. Try again.");
      }
    });
  }

  return (
    <li className="p-5 sm:p-6">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_180px_150px] xl:items-center">
        <div className="flex min-w-0 items-start gap-3 sm:gap-4">
          <ProductImage sku={row.sku} src={row.image} alt={row.title} size={56} />
          <div className="min-w-0">
            {row.slug ? (
              <Link
                href={`/products/${row.slug}`}
                className="text-sm font-semibold leading-6 text-ink hover:text-primary hover:underline"
              >
                {row.title}
              </Link>
            ) : (
              <p className="text-sm font-semibold leading-6">{row.title}</p>
            )}
            <p className="mt-1 break-all text-xs text-muted">
              SKU {row.sku}
              {!row.slug ? " · No longer listed" : ""}
            </p>
            <p className="mt-1 text-[11px] text-muted">
              {row.saved
                ? "Saved to your practice list"
                : "Practice price on file"}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-4 rounded-lg bg-surface/60 px-3 py-2.5 xl:bg-transparent xl:p-0">
          <div>
            <p className="text-[10px] text-muted">Catalog price</p>
            <p
              className={`mt-1 text-sm tabular-nums ${row.price.kind === "negotiated" ? "text-muted line-through" : "text-ink"}`}
            >
              {row.retailPrice === null
                ? "Unavailable"
                : formatPrice(row.retailPrice)}
            </p>
          </div>
          <div>
            <p className="text-[10px] text-muted">Your price</p>
            <p
              className={`mt-1 text-sm font-semibold tabular-nums ${row.price.kind === "negotiated" ? "text-primary" : "text-ink-secondary"}`}
            >
              {row.price.kind === "negotiated"
                ? formatPrice(row.price.unitPrice)
                : row.price.kind === "requested"
                  ? "In review"
                  : "Not requested"}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 xl:justify-end">
          {row.slug && row.retailPrice !== null ? (
            <AddProductToCart row={row} />
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            disabled={!ready || pending || (!row.saved && (!row.slug || declined))}
            onClick={changeSaved}
            aria-label={`${row.saved ? "Remove" : "Save"} ${row.title}`}
          >
            {pending ? "Updating…" : row.saved ? "Remove" : "Save to list"}
          </Button>
        </div>
      </div>
      {failure ? (
        <p role="alert" className="mt-3 text-xs text-danger">
          {failure}
        </p>
      ) : null}
    </li>
  );
}

function AddProductToCart({ row }: { row: CatalogRow }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<
    { kind: "added" } | { kind: "failed"; message: string } | null
  >(null);
  const slug = row.slug;
  if (!slug) return null;
  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        className="min-h-11"
        disabled={pending}
        onClick={() => {
          setResult(null);
          startTransition(async () => {
            try {
              const response = await addToCartAction({
                productId: row.skuId,
                slug,
                title: row.title,
                sku: row.sku,
                quantity: 1,
              });
              if (response.ok) {
                setResult({ kind: "added" });
                router.refresh();
              } else setResult({ kind: "failed", message: response.error });
            } catch {
              setResult({
                kind: "failed",
                message: "Could not add this product. Try again.",
              });
            }
          });
        }}
      >
        {pending ? "Adding…" : "Add to cart"}
      </Button>
      {result?.kind === "added" ? (
        <p role="status" className="mt-1 text-xs text-primary">
          Added 1.{" "}
          <Link href="/cart" className="underline">
            View cart
          </Link>
        </p>
      ) : result?.kind === "failed" ? (
        <p role="alert" className="mt-1 max-w-40 text-xs text-danger">
          {result.message}
        </p>
      ) : null}
    </div>
  );
}
