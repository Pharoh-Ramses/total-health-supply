"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { requestPricesAction } from "@/app/actions/members";
import { Button } from "@/components/ui/button";

type RequestPricingProps = {
  count: number;
  /** Onboarding offers a way past this step, to the membership page. The account page does not. */
  notNowHref?: string;
  /** Onboarding offers a way back to saved products. */
  backHref?: string;
};

function products(count: number) {
  return `${count} ${count === 1 ? "product" : "products"}`;
}

export function RequestPricing({ count, notNowHref, backHref }: RequestPricingProps) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{ kind: "sent"; skuCount: number } | { kind: "failed"; message: string } | null>(
    null,
  );

  function request() {
    startTransition(async () => {
      const response = await requestPricesAction();
      setResult(
        response.ok
          ? { kind: "sent", skuCount: response.value.skuCount }
          : { kind: "failed", message: response.refusal.message },
      );
      if (response.ok) router.refresh();
    });
  }

  if (result?.kind === "sent") {
    return (
      <div role="status" className="rounded-lg border border-border bg-surface px-5 py-4">
        <p className="font-display text-sm font-semibold text-ink">
          Pricing requested for {products(result.skuCount)}.
        </p>
        <p className="mt-1 text-sm leading-relaxed text-ink-secondary">
          Our team will review your practice and set prices on these products. Save more at any time and request
          again to add them.
        </p>
        {notNowHref ? (
          <div className="mt-3 flex flex-wrap items-center gap-4">
            <Link
              href={notNowHref}
              className="inline-flex font-display text-sm font-medium text-primary hover:underline"
            >
              Track your application
            </Link>
            {backHref ? (
              <Link
                href={backHref}
                className="inline-flex font-display text-sm font-medium text-ink-secondary hover:text-ink hover:underline"
              >
                Edit saved products
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" size="lg" onClick={request} disabled={pending}>
          {pending ? "Requesting…" : `Request pricing on ${products(count)}`}
        </Button>
        {notNowHref ? (
          <Link
            href={notNowHref}
            className="inline-flex h-12 items-center rounded-md px-4 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
          >
            Not now
          </Link>
        ) : null}
        {backHref ? (
          <Link
            href={backHref}
            className="inline-flex h-12 items-center rounded-md px-4 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
          >
            Back to saved products
          </Link>
        ) : null}
      </div>
      {result?.kind === "failed" ? (
        <p role="alert" className="font-display text-sm text-danger">
          {result.message}
        </p>
      ) : null}
    </div>
  );
}
