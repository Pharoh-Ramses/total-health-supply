"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";

import { AddToCartButton } from "@/components/cart/add-to-cart-button";
import { ProductDescription } from "@/components/product-detail/product-description";
import { ProductFacts } from "@/components/product-detail/product-facts";
import { ProductMedia } from "@/components/product-detail/product-media";
import {
  PurchaseOptions,
  SUBSCRIBE_TERMS_HINT_ID,
  SUBSCRIBE_TERMS_ID,
} from "@/components/product-detail/purchase-options";
import { StickyAddBar } from "@/components/product-detail/sticky-add-bar";
import { RxOnlyNotice, useRxView } from "@/components/rx-prices";
import {
  VariantPicker,
  type VariantChoice,
  CARD_LIMIT,
} from "@/components/product-detail/variant-picker";
import { SaveButton } from "@/components/saved-products/save-button";
import { StockBadge } from "@/components/ui/badge";
import { QuantityError, QuantityInput } from "@/components/ui/quantity-input";
import { ZoneLink } from "@/components/zone-link";
import {
  applySubscribeAndSaveDiscount,
  SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
  type PurchaseType,
  type SubscriptionFrequency,
} from "@/lib/cart/subscribe";
import {
  getDistinctOptionLabels,
  getPrimaryAttributeName,
  getVariationOptionLabel,
  isListedCategory,
  isVariableProduct,
  pickDefaultVariation,
  htmlMentions,
  resolveProductDetails,
} from "@/lib/catalog/product-variants";
import type { ProductDetail, ProductVariation } from "@/lib/catalog/types";
import { PRESCRIPTION_ACCESS_HREF } from "@/lib/checkout/rx-reasons";
import { cn, formatPrice } from "@/lib/utils";

type ProductDetailExperienceProps = {
  product: ProductDetail;
};

function variantKey(variation: ProductVariation): string {
  return variation.skuId ?? String(variation.wooCommerceId);
}

const quietLinkClass =
  "text-primary underline underline-offset-2 transition-colors hover:text-primary-hover";

export function ProductDetailExperience({
  product: listed,
}: ProductDetailExperienceProps) {
  const rx = useRxView(listed);
  const product = rx.kind === "priced" ? rx.product : listed;
  const rxOnly = rx.kind === "rx_only";
  const hasVariations =
    isVariableProduct(product) && product.variations.length > 0;

  const choices = useMemo<VariantChoice[]>(() => {
    const labels = product.variations.map(getVariationOptionLabel);
    const shortLabels = getDistinctOptionLabels(labels);
    return product.variations.map((variation, index) => ({
      key: variantKey(variation),
      variation,
      label: labels[index],
      shortLabel: shortLabels[index],
    }));
  }, [product.variations]);

  const [selectedKey, setSelectedKey] = useState<string | null>(() => {
    const initial = pickDefaultVariation(product.variations, {
      selectedSkuId: product.selectedSkuId,
      sku: product.sku,
    });
    return initial ? variantKey(initial) : null;
  });
  const [quantity, setQuantity] = useState(1);
  const [quantityInvalid, setQuantityInvalid] = useState(false);
  const [purchaseType, setPurchaseType] = useState<PurchaseType>("one_time");
  const [subscriptionFrequency, setSubscriptionFrequency] =
    useState<SubscriptionFrequency>("monthly");
  const [termsAccepted, setTermsAccepted] = useState(false);

  const ctaRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const selectedChoice = hasVariations
    ? (choices.find((choice) => choice.key === selectedKey) ?? choices[0])
    : null;
  const selectedVariation = selectedChoice?.variation ?? null;

  const activePrice = selectedVariation ? selectedVariation.price : product.price;
  const activeRegularPrice = selectedVariation
    ? selectedVariation.regularPrice
    : product.regularPrice;
  const activeOnSale = selectedVariation
    ? selectedVariation.onSale
    : product.onSale;
  const activeStockStatus =
    selectedVariation?.stockStatus ?? product.stockStatus;
  const activeSku = selectedVariation ? selectedVariation.sku : product.sku;
  const activeImageUrl = selectedVariation?.imageUrl ?? product.imageUrl;
  const activeImageAlt =
    selectedVariation?.imageAlt ?? product.imageAlt ?? product.title;
  const sellingUnit = hasVariations
    ? (selectedVariation?.sellingUnit ?? null)
    : (product.sellingUnit ?? null);
  const packagingText = hasVariations
    ? (selectedVariation?.packaging ?? null)
    : (product.packaging ?? null);

  const details = resolveProductDetails(product, selectedVariation);
  const departments = product.categories.filter(isListedCategory);

  const saveableProduct = selectedVariation?.skuId
    ? {
        ...product,
        _id: selectedVariation.skuId,
        sku: selectedVariation.sku,
        slug: selectedVariation.slug ?? product.slug,
        price: selectedVariation.price,
        imageUrl: selectedVariation.imageUrl ?? product.imageUrl,
      }
    : product;

  const cartProductId = selectedVariation?.skuId ?? product._id;
  const cartSlug = selectedVariation?.skuId
    ? (selectedVariation.slug ?? product.slug)
    : product.slug;
  const cartVariationWooCommerceId = selectedVariation?.skuId
    ? null
    : (selectedVariation?.wooCommerceId ?? null);

  const prescription = product.distributionClass === "provider_only";
  const subscribing = purchaseType === "subscribe";
  const subscribePrice =
    activePrice != null ? applySubscribeAndSaveDiscount(activePrice) : null;
  const displayPrice =
    subscribing && subscribePrice != null ? subscribePrice : activePrice;
  const strikePrice =
    subscribing && activePrice != null && subscribePrice != null
      ? subscribePrice < activePrice
        ? activePrice
        : null
      : activeOnSale &&
          activeRegularPrice != null &&
          activePrice != null &&
          activeRegularPrice > activePrice
        ? activeRegularPrice
        : null;
  const quote = new URLSearchParams({
    name: selectedVariation?.name ? `${product.title} · ${selectedVariation.name}` : product.title,
    quantity: String(quantity),
  });
  if (activeSku) quote.set("sku", activeSku);
  const unit = sellingUnit ?? packagingText;
  if (unit) quote.set("unit", unit);

  const variantPrices = new Set(
    product.variations.map((variation) => variation.price),
  );
  const showVariantPrices = variantPrices.size > 1;
  const awaitingTerms = subscribing && !termsAccepted;
  const ctaLabel = "Add to cart";

  const cartProps = {
    productId: cartProductId,
    slug: cartSlug,
    title: product.title,
    sku: activeSku,
    variationWooCommerceId: cartVariationWooCommerceId,
    quantity,
    purchaseType,
    subscriptionFrequency: subscribing ? subscriptionFrequency : null,
  };

  function focusField(id: string) {
    const field = document.getElementById(id);
    if (!field) return;
    field.scrollIntoView({ block: "center" });
    field.focus({ preventScroll: true });
  }

  const stickyDetail = [
    quantity > 1 && !quantityInvalid ? `Qty ${quantity}` : null,
    selectedChoice?.shortLabel ?? null,
    sellingUnit,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="grid gap-6 md:grid-cols-2 md:gap-8 lg:grid-cols-[minmax(0,1.1fr)_minmax(22rem,1fr)] lg:gap-12 xl:gap-16">
      <div className="md:sticky md:top-24 md:self-start">
        <ProductMedia
          src={activeImageUrl}
          alt={activeImageAlt}
          sku={activeSku}
          unit={sellingUnit ?? packagingText}
        />
      </div>

      <div className="min-w-0">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            {product.brand ||
            activeOnSale ||
            activeStockStatus !== "instock" ? (
              <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                {product.brand ? (
                  <Link
                    href={`/products?brand=${encodeURIComponent(product.brand._id)}`}
                    className="inline-flex min-h-6 items-center font-display text-sm font-medium text-primary underline-offset-2 hover:underline"
                  >
                    {product.brand.title}
                  </Link>
                ) : null}
                {activeOnSale ? (
                  <span className="rounded-sm bg-danger-subtle px-2 py-0.5 font-display text-xs font-medium text-danger">
                    On sale
                  </span>
                ) : null}
                {activeStockStatus !== "instock" ? (
                  <StockBadge status={activeStockStatus} />
                ) : null}
              </div>
            ) : null}
            <h1 className="font-display text-[clamp(1.5rem,2.6vw,2.125rem)] font-semibold leading-tight text-ink">
              {product.title}
            </h1>
          </div>
          <SaveButton
            product={saveableProduct}
            variant="labeled"
            className="relative shrink-0"
          />
        </div>

        {activeSku || sellingUnit ? (
          <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 font-display text-sm">
            {activeSku ? (
              <div className="flex gap-1.5">
                <dt className="text-muted">SKU</dt>
                <dd className="font-medium tabular-nums text-ink-secondary">
                  {activeSku}
                </dd>
              </div>
            ) : null}
            {sellingUnit ? (
              <div className="flex gap-1.5">
                <dt className="text-muted">Sold as</dt>
                <dd className="font-semibold text-ink">{sellingUnit}</dd>
              </div>
            ) : null}
          </dl>
        ) : null}

        {rxOnly ? (
          <RxOnlyNotice className="mt-4" />
        ) : (
          <div className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 font-display">
            <p className="text-3xl font-semibold tabular-nums text-ink">
              {formatPrice(displayPrice)}
            </p>
            {strikePrice != null ? (
              <p className="text-base tabular-nums text-muted line-through">
                <span className="sr-only">Regular price </span>
                {formatPrice(strikePrice)}
              </p>
            ) : null}
            {subscribing ? (
              <p className="text-sm font-medium text-success-ink">
                Save {SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT}%
              </p>
            ) : null}
          </div>
        )}

        {hasVariations ? (
          <div className="mt-5">
            <VariantPicker
              legend={getPrimaryAttributeName(product.primaryAttributeName)}
              choices={choices}
              selectedKey={selectedChoice?.key ?? null}
              onSelect={setSelectedKey}
              showPrices={showVariantPrices}
            />
          </div>
        ) : null}

        {rxOnly ? null : prescription ? (
          <p className="mt-5 rounded-md border border-border bg-surface px-3.5 py-3 text-sm leading-6 text-ink-secondary">
            <span className="font-display font-semibold text-ink">
              Prescription product.
            </span>{" "}
            Ordered one time and paid by invoice and bank transfer. Your
            practice needs{" "}
            <Link
              href={PRESCRIPTION_ACCESS_HREF}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              prescription access
            </Link>{" "}
            for the state you ship to.
          </p>
        ) : (
          <div className="mt-5">
            <PurchaseOptions
              purchaseType={purchaseType}
              onPurchaseTypeChange={(type) => {
                setPurchaseType(type);
                if (type === "one_time") setTermsAccepted(false);
              }}
              oneTimePrice={activePrice}
              subscribePrice={subscribePrice}
              frequency={subscriptionFrequency}
              onFrequencyChange={setSubscriptionFrequency}
              termsAccepted={termsAccepted}
              onTermsAcceptedChange={setTermsAccepted}
            />
          </div>
        )}

        {selectedChoice && choices.length > CARD_LIMIT ? (
          <p className="mt-5 rounded-md bg-surface px-3.5 py-2.5 font-display text-sm leading-snug text-ink-secondary">
            <span className="text-muted">Selected:</span>{" "}
            <span className="font-medium text-ink">{selectedChoice.label}</span>
            {selectedChoice.variation.sku ? (
              <>
                <span aria-hidden className="text-muted">
                  {" "}
                  ·{" "}
                </span>
                <span className="whitespace-nowrap tabular-nums">
                  <span className="sr-only">, </span>SKU{" "}
                  {selectedChoice.variation.sku}
                </span>
              </>
            ) : null}
          </p>
        ) : null}

        {rxOnly ? null : (
          <div
            ref={ctaRef}
            className={cn(
              "grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1.5",
              selectedChoice && choices.length > CARD_LIMIT ? "mt-3" : "mt-5",
            )}
          >
            <label
              htmlFor="product-quantity"
              className="col-span-2 font-display text-xs text-muted"
            >
              Qty{unit ? ` · ${unit}` : ""}
            </label>
            <QuantityInput
              stepper
              size="md"
              id="product-quantity"
              label="Quantity"
              value={quantity}
              onChange={setQuantity}
              onInvalidChange={setQuantityInvalid}
              className="self-start"
            />
            <AddToCartButton
              {...cartProps}
              disabled={awaitingTerms || quantityInvalid}
              ariaDescribedBy={
                quantityInvalid
                  ? "product-quantity-error"
                  : awaitingTerms
                    ? SUBSCRIBE_TERMS_HINT_ID
                    : undefined
              }
              size="md"
            >
              {ctaLabel}
            </AddToCartButton>
            {quantityInvalid ? (
              <QuantityError id="product-quantity" className="col-span-2" />
            ) : null}
          </div>
        )}

        <p className="mt-3 font-display text-xs leading-relaxed text-muted">
          Questions about pack size or volume pricing?{" "}
          <ZoneLink href="/contact" className={quietLinkClass}>
            Contact customer care
          </ZoneLink>{" "}
          or{" "}
          <ZoneLink href={`/request-a-quote?${quote}`} className={quietLinkClass}>
            request a quote
          </ZoneLink>
          .
        </p>

        <ProductFacts
          brand={product.brand}
          packaging={
            packagingText &&
            !htmlMentions(details.sharedHtml, packagingText) &&
            !htmlMentions(details.variantHtml, packagingText)
              ? packagingText
              : null
          }
          weight={product.weight}
          departments={departments}
        />

        {details.sharedHtml ? (
          <section
            aria-labelledby="product-details-heading"
            className="mt-6 border-t border-border pt-6"
          >
            <h2
              id="product-details-heading"
              className="font-display text-lg font-semibold text-ink"
            >
              Product details
            </h2>
            <ProductDescription html={details.sharedHtml} className="mt-3" />
            {details.variantHtml ? (
              <div className="mt-5 rounded-md border border-border px-4 py-3">
                <h3 className="font-display text-xs font-medium text-muted">
                  {selectedChoice?.shortLabel ?? "Selected option"}
                </h3>
                <ProductDescription
                  html={details.variantHtml}
                  className="mt-1.5"
                />
              </div>
            ) : null}
          </section>
        ) : null}

        <div ref={endRef} aria-hidden className="h-px" />
      </div>

      {rxOnly ? null : (
        <StickyAddBar
          ctaRef={ctaRef}
          endRef={endRef}
          price={formatPrice(displayPrice)}
          detail={stickyDetail || null}
        >
          {quantityInvalid || awaitingTerms ? (
            <button
              type="button"
              onClick={() =>
                focusField(quantityInvalid ? "product-quantity" : SUBSCRIBE_TERMS_ID)
              }
              className="inline-flex h-11 w-full items-center justify-center rounded-md border border-border-input bg-bg px-4 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              {quantityInvalid ? "Fix quantity" : "Review terms"}
            </button>
          ) : (
            <AddToCartButton
              {...cartProps}
              size="md"
              ariaLabel={
                selectedChoice
                  ? `${ctaLabel}: ${selectedChoice.shortLabel}`
                  : undefined
              }
            >
              {ctaLabel}
            </AddToCartButton>
          )}
        </StickyAddBar>
      )}
    </div>
  );
}
