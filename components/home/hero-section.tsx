import Image from "next/image";
import Link from "next/link";

import { ProductSearch } from "@/components/product-search";
import type { HomepageContent } from "@/lib/payload/homepage-types";

type HeroSectionProps = {
  content: Pick<
    HomepageContent,
    "heroHeadline" | "heroDescription" | "heroPromo"
  >;
};

export function HeroSection({ content }: HeroSectionProps) {
  const { heroHeadline, heroDescription, heroPromo } = content;
  const promoImage =
    heroPromo.imageUrl ?? heroPromo.product?.imageUrl ?? null;
  const promoHref =
    heroPromo.ctaHref ??
    (heroPromo.product?.slug ? `/products/${heroPromo.product.slug}` : "/products");

  return (
    <section className="border-b border-border bg-bg">
      <div className="mx-auto grid w-full max-w-7xl gap-8 px-6 py-12 lg:grid-cols-[1.05fr_0.95fr] lg:items-stretch lg:gap-10 lg:py-16">
        <div className="flex flex-col justify-center">
          <h1 className="max-w-xl text-balance font-display text-[clamp(2.25rem,5vw+0.5rem,3.5rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink">
            {heroHeadline}
          </h1>
          <p className="mt-4 max-w-lg text-pretty text-lg text-ink-secondary">
            {heroDescription}
          </p>
          <div className="mt-7 max-w-xl">
            <ProductSearch variant="hero" />
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/products"
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
            >
              Browse catalog
            </Link>
            <Link
              href="/categories"
              className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-surface px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface-raised"
            >
              Shop by category
            </Link>
          </div>
        </div>

        {heroPromo.enabled && (
          <div className="relative overflow-hidden rounded-lg border border-border bg-[oklch(0.18_0.03_230)] text-bg lg:min-h-[360px]">
            {promoImage && (
              <Image
                src={promoImage}
                alt={heroPromo.imageAlt ?? heroPromo.headline}
                fill
                sizes="(max-width: 1024px) 100vw, 520px"
                className="object-cover opacity-40"
                priority
              />
            )}
            <div className="relative flex h-full flex-col justify-end p-6 sm:p-8">
              {heroPromo.eyebrow && (
                <p className="font-display text-xs font-medium text-bg/80">
                  {heroPromo.eyebrow}
                </p>
              )}
              <h2 className="mt-2 max-w-md font-display text-2xl font-semibold leading-tight tracking-[-0.02em] sm:text-3xl">
                {heroPromo.headline}
              </h2>
              {heroPromo.description && (
                <p className="mt-3 max-w-md text-pretty text-sm text-bg/85 sm:text-base">
                  {heroPromo.description}
                </p>
              )}
              <Link
                href={promoHref}
                className="mt-6 inline-flex w-fit items-center justify-center rounded-md bg-accent px-5 py-2.5 font-display text-sm font-semibold text-bg transition-opacity hover:opacity-90"
              >
                {heroPromo.ctaLabel}
              </Link>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
