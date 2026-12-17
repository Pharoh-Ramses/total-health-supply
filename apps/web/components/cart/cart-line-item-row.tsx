"use client";

import { changeBrowserCart } from "@/lib/cart/browser";

import Link from "next/link";
import {
  createContext,
  useContext,
  useState,
  useTransition,
  type ReactNode,
} from "react";

import {
  type CartActionResult,
  clearCartAction,
  removeCartItemAction,
  updateCartItemQuantityAction,
} from "@/app/actions/cart";
import { ProductImage } from "@/components/product-card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  formatSubscriptionFrequency,
  SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
} from "@/lib/cart/subscribe";
import type { CheckoutLineItem } from "@/lib/cart/checkout";
import { formatMoneyFromCents } from "@/lib/square/money";
import {
  MAX_QUANTITY,
  parseQuantity,
  QUANTITY_ERROR,
} from "@/lib/cart/quantity";
import type { CartItem } from "@/lib/cart/types";

type Edit = () => Promise<CartActionResult>;
const Editor = createContext<{
  pending: boolean;
  revision: number;
  save: (edit: Edit) => void;
} | null>(null);

export function CartEditor({
  children,
  revision,
}: {
  children: ReactNode;
  revision: number;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function save(edit: Edit) {
    setError(null);
    startTransition(async () => {
      const result = await changeBrowserCart(edit);
      if (!result.ok) setError(result.error);
    });
  }
  return (
    <Editor.Provider value={{ pending, save, revision }}>
      {error && (
        <p role="alert" className="mt-4 text-danger">
          {error}
        </p>
      )}
      {children}
    </Editor.Provider>
  );
}

export function CheckoutLink() {
  const { pending } = useContext(Editor)!;
  return (
    <Link
      href="/checkout"
      aria-disabled={pending}
      onClick={(event) => {
        if (pending) event.preventDefault();
      }}
      className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-md bg-primary px-5 font-display text-base font-medium text-bg hover:bg-primary-hover aria-disabled:opacity-60"
    >
      {pending ? "Updating cart…" : "Check out"}
    </Link>
  );
}

type CartLineItemRowProps = {
  item: CartItem;
  pricing?: CheckoutLineItem;
};

export function CartLineItemRow({ item, pricing }: CartLineItemRowProps) {
  const { pending: isPending, save, revision } = useContext(Editor)!;
  const [draft, setDraft] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const isSubscribe =
    (pricing?.purchaseType ?? item.purchaseType) === "subscribe";
  const subscribeRefused =
    pricing?.prescription && item.purchaseType === "subscribe";

  return (
    <li
      className="grid grid-cols-[56px_minmax(0,1fr)] gap-x-4 gap-y-3 py-5 transition-opacity data-[pending=true]:opacity-60 sm:grid-cols-[72px_minmax(0,1fr)_auto]"
      data-pending={isPending}
    >
      <ProductImage
        sku={pricing?.sku ?? item.sku}
        src={pricing?.imageUrl ?? null}
        alt={item.title}
        size={72}
        className="row-span-2 sm:row-span-1"
      />
      <div className="min-w-0">
        <Link
          href={`/products/${item.slug}`}
          className="block font-display text-sm font-semibold leading-snug text-ink hover:text-primary sm:text-[0.9375rem]"
        >
          {item.title}
        </Link>
        <p className="mt-1 font-display text-xs leading-relaxed text-muted">
          {[
            item.sku ? `SKU ${item.sku}` : null,
            pricing?.packaging ?? "Check pack size with customer care",
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {pricing?.prescription ? (
          <div className="mt-1.5">
            <Badge variant="neutral">Prescription</Badge>
          </div>
        ) : null}
        {subscribeRefused ? (
          <p className="mt-1 font-display text-xs text-ink-secondary">
            Prescription products are ordered one time. Subscribe &amp; Save
            doesn&apos;t apply.
          </p>
        ) : null}
        {isSubscribe ? (
          <p className="mt-1 font-display text-xs text-accent">
            Subscribe &amp; Save ·{" "}
            {formatSubscriptionFrequency(item.subscriptionFrequency)}
            {pricing?.priceKind === "company"
              ? " · Company price"
              : ` · ${SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT}% off`}
          </p>
        ) : pricing?.priceKind === "company" ? (
          <p className="mt-1 font-display text-xs text-accent">Company price</p>
        ) : null}
        {item.needsQuantity ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            We saved this item, but its previous quantity was invalid. Enter a
            whole number from 1 to 999 or choose Remove.
          </p>
        ) : !pricing ? (
          <p role="alert" className="mt-2 text-sm text-danger">
            Price unavailable. Remove this item or contact customer care before
            checkout.
          </p>
        ) : null}
        <div className="mt-3 flex items-center gap-3">
          <label className="sr-only" htmlFor={`cart-qty-${item.key}`}>
            Quantity for {item.title}
          </label>
          <Input
            id={`cart-qty-${item.key}`}
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_QUANTITY}
            inputSize="sm"
            className="w-20 px-2 text-center tabular-nums"
            value={draft ?? (item.needsQuantity ? "" : String(item.quantity))}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? `cart-error-${item.key}` : undefined}
            disabled={isPending}
            onChange={(event) => {
              setDraft(event.target.value);
              setInvalid(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
              if (event.key === "Escape") {
                setDraft(null);
                setInvalid(false);
              }
            }}
            onBlur={() => {
              if (draft === null) return;
              const next = parseQuantity(draft);
              setDraft(null);
              setInvalid(next === null);
              if (
                next !== null &&
                (item.needsQuantity || next !== item.quantity)
              ) {
                save(() =>
                  updateCartItemQuantityAction(item.key, next, revision),
                );
              }
            }}
          />
          <button
            type="button"
            disabled={isPending}
            className="font-display text-sm text-ink-secondary underline-offset-4 hover:text-danger hover:underline disabled:opacity-50"
            onClick={() => save(() => removeCartItemAction(item.key, revision))}
          >
            Remove
          </button>
        </div>
        {invalid && !item.needsQuantity && (
          <p
            id={`cart-error-${item.key}`}
            role="alert"
            className="mt-2 text-sm text-danger"
          >
            {QUANTITY_ERROR} Quantity kept at {item.quantity}. Choose Remove to
            delete this item.
          </p>
        )}
      </div>
      {pricing ? (
        <div className="col-start-2 font-display tabular-nums sm:col-start-3 sm:text-right">
          <p className="font-semibold text-ink">
            {formatMoneyFromCents(pricing.lineTotalCents)}
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {formatMoneyFromCents(pricing.unitPriceCents)} each
          </p>
        </div>
      ) : null}
    </li>
  );
}

export function ClearCartButton() {
  const { pending: isPending, save, revision } = useContext(Editor)!;

  return (
    <button
      type="button"
      disabled={isPending}
      className="font-display text-sm text-ink-secondary underline-offset-4 hover:text-danger hover:underline disabled:opacity-50"
      onClick={() => {
        if (!window.confirm("Remove all items from your cart?")) return;
        save(() => clearCartAction(revision));
      }}
    >
      Clear cart
    </button>
  );
}
