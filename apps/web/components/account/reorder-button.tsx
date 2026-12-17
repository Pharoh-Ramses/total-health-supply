"use client";

import { changeBrowserCart } from "@/lib/cart/browser";

import Link from "next/link";
import { useState, useTransition } from "react";

import {
  type CartActionResult,
  reorderOrderAction,
  reorderPurchaseAction,
} from "@/app/actions/cart";
import { Button } from "@/components/ui/button";

type ReorderButtonProps = {
  kind: "order" | "purchase";
  id: string;
  label?: string;
  size?: "sm" | "md";
  className?: string;
};

export function ReorderButton({
  kind,
  id,
  label = "Reorder",
  size = "sm",
  className,
}: ReorderButtonProps) {
  const [result, setResult] = useState<CartActionResult | null>(null);
  const [isPending, startTransition] = useTransition();

  if (result?.ok) {
    return (
      <div className={className}>
        <p
          role="status"
          className="max-w-52 text-pretty text-sm leading-5 text-ink"
        >
          Added {result.added} {result.added === 1 ? "unit" : "units"}.{" "}
          {result.itemCount > result.added
            ? `Your cart went from ${result.itemCount - result.added} to ${result.itemCount} units.`
            : `${result.itemCount} in your cart.`}
          {result.skipped ? (
            <span className="mt-1 block font-medium text-warning-ink">
              {result.skipped}{" "}
              {result.skipped === 1
                ? "unavailable item was"
                : "unavailable items were"}{" "}
              skipped.
            </span>
          ) : null}
        </p>
        <Link
          href="/cart"
          className="mt-2 inline-flex min-h-11 items-center rounded-md bg-primary px-4 text-sm font-semibold text-bg hover:bg-primary-hover"
        >
          Review cart
        </Link>
      </div>
    );
  }

  return (
    <div className={className}>
      <Button
        type="button"
        size={size}
        className="min-h-11"
        disabled={isPending}
        onClick={() => {
          setResult(null);
          startTransition(async () => {
            setResult(
              await changeBrowserCart(() =>
                kind === "order"
                  ? reorderOrderAction(id)
                  : reorderPurchaseAction(id),
              ),
            );
          });
        }}
      >
        {isPending ? "Adding…" : label}
      </Button>
      {result ? (
        <p
          role="alert"
          className="mt-2 max-w-52 text-pretty font-display text-xs text-danger"
        >
          {result.error}
        </p>
      ) : null}
    </div>
  );
}
