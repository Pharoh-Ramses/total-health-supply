import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/page-header";
import { ProductSearch } from "@/components/product-search";
import {
  SITE_DEFAULT_DESCRIPTION,
  buildPageMetadata,
} from "@/lib/seo/metadata";

const TITLE = "Order medical supplies";

export const metadata: Metadata = buildPageMetadata({
  title: TITLE,
  description: SITE_DEFAULT_DESCRIPTION,
  path: "/",
});

export default function ShopHomePage() {
  return (
    <div className="mx-auto w-full max-w-7xl px-6 py-10 lg:py-14">
      <PageHeader
        eyebrow="Shop"
        title={TITLE}
        description="Search the catalog by name or SKU, then open a department or the full product list."
      >
        <ProductSearch variant="hero" />
      </PageHeader>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/products"
          className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-primary-hover active:scale-[0.98] motion-reduce:transform-none"
        >
          Browse catalog
        </Link>
        <Link
          href="/categories"
          className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          Shop by category
        </Link>
        <Link
          href="/cart"
          className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
        >
          View cart
        </Link>
      </div>
    </div>
  );
}
