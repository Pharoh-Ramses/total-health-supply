"use client";

import Image from "next/image";
import { ZoneLink } from "@/components/zone-link";
import { useMemo, useState } from "react";

import { AddToCartButton } from "@/components/cart/add-to-cart-button";
import { StockBadge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  applySubscribeAndSaveDiscount,
  formatNextDeliveryDate,
  getNextDeliveryDate,
  SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
  SUBSCRIBE_AND_SAVE_TERMS_CHECKBOX_LABEL,
  SUBSCRIBE_AND_SAVE_TERMS_SUMMARY,
  SUBSCRIPTION_FREQUENCY_OPTIONS,
  type PurchaseType,
  type SubscriptionFrequency,
} from "@/lib/cart/subscribe";
import {
  getPrimaryAttributeName,
  getVariationOptionLabel,
  isVariableProduct,
} from "@/lib/catalog/product-variants";
import type { ProductDetail, ProductVariation } from "@/lib/catalog/types";
import { formatPrice } from "@/lib/utils";

type ProductDetailExperienceProps = {
  product: ProductDetail;
};

function pickDefaultVariation(
  variations: ProductVariation[],
): ProductVariation | null {
  if (variations.length === 0) {
    return null;
  }

  const inStock = variations.find(
    (variation) => variation.stockStatus !== "outofstock",
  );

  return inStock ?? variations[0] ?? null;
}

export function ProductDetailExperience({ product }: ProductDetailExperienceProps) {
  const hasVariations = isVariableProduct(product);
  const [selectedVariationId, setSelectedVariationId] = useState<number | null>(
    () => pickDefaultVariation(product.variations)?.wooCommerceId ?? null,
  );
  const [quantity, setQuantity] = useState(1);
  const [optionFilter, setOptionFilter] = useState("");
  const [purchaseType, setPurchaseType] = useState<PurchaseType>("one_time");
  const [subscriptionFrequency, setSubscriptionFrequency] =
    useState<SubscriptionFrequency>("monthly");
  const [termsAccepted, setTermsAccepted] = useState(false);

  const selectedVariation = useMemo(() => {
    if (!hasVariations) {
      return null;
    }

    return (
      product.variations.find(
        (variation) => variation.wooCommerceId === selectedVariationId,
      ) ?? pickDefaultVariation(product.variations)
    );
  }, [hasVariations, product.variations, selectedVariationId]);

  const activePrice = selectedVariation?.price ?? product.price;
  const activeRegularPrice =
    selectedVariation?.regularPrice ?? product.regularPrice;
  const activeOnSale = selectedVariation?.onSale ?? product.onSale;
  const activeStockStatus =
    selectedVariation?.stockStatus ?? product.stockStatus;
  const activeSku = selectedVariation?.sku ?? product.sku;
  const activeManageStock =
    selectedVariation?.manageStock ?? product.manageStock;
  const activeStockQuantity =
    selectedVariation?.stockQuantity ?? product.stockQuantity;
  const activeImageUrl = selectedVariation?.imageUrl ?? product.imageUrl;
  const activeImageAlt =
    selectedVariation?.imageAlt ?? product.imageAlt ?? product.title;

  const subscribePrice =
    activePrice != null ? applySubscribeAndSaveDiscount(activePrice) : null;
  const displayPrice =
    purchaseType === "subscribe" && subscribePrice != null
      ? subscribePrice
      : activePrice;
  const nextDeliveryLabel = formatNextDeliveryDate(
    getNextDeliveryDate(subscriptionFrequency),
  );

  const attributeName = getPrimaryAttributeName(
    product.primaryAttributeName,
    product.variationCount ?? product.variations.length,
  );

  const filteredVariations = useMemo(() => {
    const query = optionFilter.trim().toLowerCase();
    if (!query) {
      return product.variations;
    }

    return product.variations.filter((variation) => {
      const label = getVariationOptionLabel(variation).toLowerCase();
      const sku = variation.sku?.toLowerCase() ?? "";
      return label.includes(query) || sku.includes(query);
    });
  }, [optionFilter, product.variations]);

  const useCompactPicker = product.variations.length > 8;
  const outOfStock = activeStockStatus === "outofstock";

  return (
    <div className="grid gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16">
      <div className="relative aspect-square overflow-hidden rounded-xl border border-border bg-surface">
        {activeImageUrl ? (
          <Image
            src={activeImageUrl}
            alt={activeImageAlt}
            fill
            sizes="(max-width: 1024px) 100vw, 480px"
            className="object-contain p-6"
            priority
          />
        ) : (
          <div className="flex size-full items-center justify-center font-display text-sm text-muted">
            No image available
          </div>
        )}
      </div>

      <div>
        <div className="flex flex-wrap items-start gap-3">
          <StockBadge status={activeStockStatus} />
          {activeOnSale && (
            <span className="rounded-sm bg-danger-subtle px-2.5 py-0.5 font-display text-xs font-medium text-danger">
              On sale
            </span>
          )}
          {hasVariations && (
            <span className="rounded-sm bg-surface px-2.5 py-0.5 font-display text-xs font-medium text-ink-secondary">
              {(product.variationCount ?? product.variations.length).toLocaleString()}{" "}
              options
            </span>
          )}
        </div>

        <h1 className="mt-4 font-display text-[clamp(1.75rem,3vw,2.25rem)] font-semibold leading-tight text-ink">
          {product.title}
        </h1>

        {activeSku && (
          <p className="mt-2 font-display text-sm text-muted">
            SKU{" "}
            <span className="font-medium text-ink-secondary">{activeSku}</span>
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-baseline gap-3">
          <p className="font-display text-3xl font-semibold text-ink">
            {formatPrice(displayPrice)}
          </p>
          {purchaseType === "subscribe" &&
          activePrice != null &&
          subscribePrice != null &&
          subscribePrice < activePrice ? (
            <p className="font-display text-lg text-muted line-through">
              {formatPrice(activePrice)}
            </p>
          ) : activeOnSale && activeRegularPrice != null ? (
            <p className="font-display text-lg text-muted line-through">
              {formatPrice(activeRegularPrice)}
            </p>
          ) : null}
          {purchaseType === "subscribe" ? (
            <p className="font-display text-sm font-medium text-accent">
              Save {SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT}%
            </p>
          ) : null}
        </div>

        {hasVariations && (
          <div className="mt-8 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <label
                htmlFor="product-option"
                className="font-display text-sm font-medium text-ink"
              >
                {attributeName}
              </label>
              <span className="font-display text-xs text-muted">
                {product.variations.length.toLocaleString()} available
              </span>
            </div>

            {useCompactPicker ? (
              <div className="space-y-3">
                <Input
                  type="search"
                  value={optionFilter}
                  onChange={(event) => setOptionFilter(event.target.value)}
                  placeholder={`Search ${attributeName.toLowerCase()} or SKU`}
                  aria-label={`Filter ${attributeName.toLowerCase()} options`}
                />
                <select
                  id="product-option"
                  value={selectedVariation?.wooCommerceId ?? ""}
                  onChange={(event) =>
                    setSelectedVariationId(Number(event.target.value))
                  }
                  className="h-11 w-full rounded-md border border-border bg-bg px-4 font-display text-sm text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                >
                  {filteredVariations.length === 0 ? (
                    <option value="">No options match your search</option>
                  ) : (
                    filteredVariations.map((variation) => (
                      <option
                        key={variation.wooCommerceId}
                        value={variation.wooCommerceId}
                      >
                        {getVariationOptionLabel(variation)}
                        {variation.price != null
                          ? ` · ${formatPrice(variation.price)}`
                          : ""}
                        {variation.stockStatus === "outofstock"
                          ? " · Out of stock"
                          : ""}
                      </option>
                    ))
                  )}
                </select>
              </div>
            ) : (
              <div
                id="product-option"
                role="radiogroup"
                aria-label={attributeName}
                className="flex flex-wrap gap-2"
              >
                {product.variations.map((variation) => {
                  const selected =
                    variation.wooCommerceId === selectedVariation?.wooCommerceId;
                  const label = getVariationOptionLabel(variation);

                  return (
                    <button
                      key={variation.wooCommerceId}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() =>
                        setSelectedVariationId(variation.wooCommerceId)
                      }
                      className={[
                        "rounded-md border px-3 py-2 font-display text-sm transition-colors",
                        selected
                          ? "border-primary bg-primary/5 text-ink"
                          : "border-border text-ink-secondary hover:border-border-strong hover:text-ink",
                        variation.stockStatus === "outofstock"
                          ? "opacity-60"
                          : "",
                      ].join(" ")}
                    >
                      <span className="block font-medium">{label}</span>
                      {variation.price != null && (
                        <span className="mt-0.5 block text-xs text-muted">
                          {formatPrice(variation.price)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {product.shortDescriptionHtml && (
          <div
            className="prose-product mt-6 max-w-prose text-pretty text-ink-secondary"
            dangerouslySetInnerHTML={{ __html: product.shortDescriptionHtml }}
          />
        )}

        <fieldset className="mt-8 space-y-3">
          <legend className="font-display text-sm font-medium text-ink">
            Purchase options
          </legend>
          <div
            role="radiogroup"
            aria-label="Purchase options"
            className="grid gap-2 sm:grid-cols-2"
          >
            <button
              type="button"
              role="radio"
              aria-checked={purchaseType === "one_time"}
              onClick={() => {
                setPurchaseType("one_time");
                setTermsAccepted(false);
              }}
              className={[
                "rounded-md border px-4 py-3 text-left transition-colors",
                purchaseType === "one_time"
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-border-strong",
              ].join(" ")}
            >
              <span className="block font-display text-sm font-semibold text-ink">
                One-time purchase
              </span>
              <span className="mt-1 block font-display text-xs text-muted">
                {formatPrice(activePrice)}
              </span>
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={purchaseType === "subscribe"}
              onClick={() => setPurchaseType("subscribe")}
              className={[
                "rounded-md border px-4 py-3 text-left transition-colors",
                purchaseType === "subscribe"
                  ? "border-primary bg-primary/5"
                  : "border-border hover:border-border-strong",
              ].join(" ")}
            >
              <span className="block font-display text-sm font-semibold text-ink">
                Subscribe &amp; Save
              </span>
              <span className="mt-1 block font-display text-xs text-muted">
                {formatPrice(subscribePrice)} · {SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT}% off
              </span>
            </button>
          </div>

          {purchaseType === "subscribe" ? (
            <div className="space-y-3 rounded-md border border-border bg-surface px-4 py-4">
              <label
                htmlFor="subscription-frequency"
                className="font-display text-sm font-medium text-ink"
              >
                Delivery frequency
              </label>
              <select
                id="subscription-frequency"
                value={subscriptionFrequency}
                onChange={(event) =>
                  setSubscriptionFrequency(
                    event.target.value as SubscriptionFrequency,
                  )
                }
                className="h-11 w-full rounded-md border border-border bg-bg px-4 font-display text-sm text-ink focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                {SUBSCRIPTION_FREQUENCY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="font-display text-xs text-ink-secondary">
                {SUBSCRIBE_AND_SAVE_TERMS_SUMMARY} First recurring delivery
                estimated {nextDeliveryLabel}. Cancel or pause anytime from your
                account.
              </p>
              <label
                htmlFor="subscribe-terms"
                className="flex cursor-pointer items-start gap-3"
              >
                <input
                  id="subscribe-terms"
                  type="checkbox"
                  checked={termsAccepted}
                  onChange={(event) => setTermsAccepted(event.target.checked)}
                  className="mt-1 size-4 shrink-0 rounded border-border text-primary focus:ring-2 focus:ring-primary/20"
                />
                <span className="font-display text-xs leading-relaxed text-ink">
                  {SUBSCRIBE_AND_SAVE_TERMS_CHECKBOX_LABEL}
                </span>
              </label>
            </div>
          ) : null}
        </fieldset>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          {!hasVariations && (
            <>
              <label className="sr-only" htmlFor="product-quantity">
                Quantity
              </label>
              <Input
                id="product-quantity"
                type="number"
                min={1}
                max={999}
                value={quantity}
                onChange={(event) =>
                  setQuantity(Math.max(1, Number(event.target.value) || 1))
                }
                inputSize="md"
                className="w-20 text-center"
                disabled={outOfStock}
              />
            </>
          )}
          <AddToCartButton
            productId={product._id}
            slug={product.slug}
            title={product.title}
            sku={activeSku}
            variationWooCommerceId={selectedVariation?.wooCommerceId ?? null}
            quantity={quantity}
            purchaseType={purchaseType}
            subscriptionFrequency={
              purchaseType === "subscribe" ? subscriptionFrequency : null
            }
            disabled={
              outOfStock ||
              (hasVariations && !selectedVariation) ||
              (purchaseType === "subscribe" && !termsAccepted)
            }
            size="lg"
          >
            {outOfStock
              ? "Out of stock"
              : purchaseType === "subscribe"
                ? "Subscribe & Save"
                : "Add to cart"}
          </AddToCartButton>
          {purchaseType === "subscribe" && !termsAccepted ? (
            <p className="basis-full font-display text-xs text-muted">
              Accept the Subscribe &amp; Save terms to continue.
            </p>
          ) : null}
          <ZoneLink
            href="/request-a-quote"
            className="inline-flex h-12 items-center justify-center rounded-md border border-border bg-surface px-6 font-display text-base font-medium text-ink transition-colors hover:bg-surface-raised"
          >
            Request quote
          </ZoneLink>
        </div>

        <dl className="mt-10 grid gap-4 border-t border-border pt-8 sm:grid-cols-2">
          {product.brand && (
            <div>
              <dt className="font-display text-xs font-medium text-muted">
                Brand
              </dt>
              <dd className="mt-1 font-display text-sm text-ink">
                {product.brand.title}
              </dd>
            </div>
          )}
          {product.weight && (
            <div>
              <dt className="font-display text-xs font-medium text-muted">
                Weight
              </dt>
              <dd className="mt-1 font-display text-sm text-ink">
                {product.weight}
              </dd>
            </div>
          )}
          {activeManageStock && activeStockQuantity != null && (
            <div>
              <dt className="font-display text-xs font-medium text-muted">
                Available quantity
              </dt>
              <dd className="mt-1 font-display text-sm text-ink">
                {activeStockQuantity.toLocaleString()}
              </dd>
            </div>
          )}
        </dl>
      </div>
    </div>
  );
}
