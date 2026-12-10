"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { isRxProduct, RX_ONLY_LABEL } from "@/lib/catalog/rx-price";
import type { ProductDetail, ProductListItem } from "@/lib/catalog/types";
import { PRESCRIPTION_ACCESS_HREF } from "@/lib/checkout/rx-reasons";
import { cn } from "@/lib/utils";

/** How one product shows to this viewer. Catalog pages render `rx_only` for every Rx product until the shopper's Rx approval is confirmed. */
export type RxView =
  | { kind: "listed" }
  | { kind: "rx_only" }
  | { kind: "priced"; product: ProductDetail };

type RxPrices = {
  priced: (slug: string) => ProductDetail | undefined;
  want: (slug: string) => void;
};

const RxPricesContext = createContext<RxPrices>({
  priced: () => undefined,
  want: () => {},
});

const SLUGS_PER_REQUEST = 48;

async function fetchPriced(slugs: string[]): Promise<Record<string, ProductDetail>> {
  try {
    const query = new URLSearchParams(slugs.map((slug) => ["slug", slug]));
    const response = await fetch(`/member/rx-products?${query}`, { cache: "no-store" });
    if (!response.ok) return {};
    const body = (await response.json()) as { bySlug?: Record<string, ProductDetail> };
    return body.bySlug ?? {};
  } catch {
    return {};
  }
}

/** Fetches Rx prices for a signed-in shopper, once per product, batching the products a render shows. */
export function RxPricesProvider({ children }: { children: ReactNode }) {
  const { userId } = useAuth();
  const [priced, setPriced] = useState<{ userId: string; bySlug: Record<string, ProductDetail> } | null>(null);
  const asked = useRef<{ userId: string; slugs: Set<string>; queued: string[] } | null>(null);

  const want = useCallback(
    (slug: string) => {
      if (!userId) return;
      if (asked.current?.userId !== userId) asked.current = { userId, slugs: new Set(), queued: [] };
      const batch = asked.current;
      if (batch.slugs.has(slug)) return;
      batch.slugs.add(slug);
      batch.queued.push(slug);
      if (batch.queued.length > 1) return;
      queueMicrotask(() => {
        const slugs = batch.queued.splice(0);
        for (let start = 0; start < slugs.length; start += SLUGS_PER_REQUEST) {
          void fetchPriced(slugs.slice(start, start + SLUGS_PER_REQUEST)).then((found) =>
            setPriced((prev) => ({
              userId,
              bySlug: { ...(prev?.userId === userId ? prev.bySlug : {}), ...found },
            })),
          );
        }
      });
    },
    [userId],
  );

  const value = useMemo<RxPrices>(
    () => ({
      priced: (slug) => (userId && priced?.userId === userId ? priced.bySlug[slug] : undefined),
      want,
    }),
    [userId, priced, want],
  );

  return <RxPricesContext.Provider value={value}>{children}</RxPricesContext.Provider>;
}

export function useRxView(product: ProductListItem): RxView {
  const { priced, want } = useContext(RxPricesContext);
  const rx = isRxProduct(product);
  useEffect(() => {
    if (rx) want(product.slug);
  }, [rx, product.slug, want]);
  if (!rx) return { kind: "listed" };
  const found = priced(product.slug);
  return found ? { kind: "priced", product: found } : { kind: "rx_only" };
}

const accessLinkClass = "font-medium text-primary underline-offset-4 hover:underline";

/** What an Rx product shows in place of its price and Add to cart. */
export function RxOnlyNotice({ className }: { className?: string }) {
  return (
    <div className={cn("rounded-md border border-border bg-surface px-3.5 py-3", className)}>
      <p className="font-display text-lg font-semibold text-ink">{RX_ONLY_LABEL}</p>
      <p className="mt-1 text-sm leading-6 text-ink-secondary">
        Prices and ordering open once we verify your practice&apos;s license.{" "}
        <Link href={PRESCRIPTION_ACCESS_HREF} className={accessLinkClass}>
          Prescription access
        </Link>
      </p>
    </div>
  );
}

/** The card's price slot for an Rx product the viewer may not see priced. */
export function RxOnlyPrice({ className }: { className?: string }) {
  return <p className={cn("font-display text-sm font-semibold text-ink", className)}>{RX_ONLY_LABEL}</p>;
}

/** The card's action slot for an Rx product the viewer may not order. */
export function RxAccessLink({ className }: { className?: string }) {
  return (
    <Link
      href={PRESCRIPTION_ACCESS_HREF}
      className={cn(
        "relative z-10 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-md border border-border bg-surface px-3 font-display text-[0.8125rem] font-medium text-primary transition-colors hover:bg-surface-raised sm:h-9 sm:text-sm",
        className,
      )}
    >
      Prescription access
    </Link>
  );
}
