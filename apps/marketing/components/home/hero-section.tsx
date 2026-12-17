import { PRACTICE_SIGNUP } from "@/lib/nav-config";
import Image from "next/image";
import { AppAnchor } from "@/components/app-anchor";

import { ShopSearchForm } from "@/components/shop-search-form";
import { SITE_NAME } from "@/lib/seo/metadata";
import type { HomepageContent } from "@/lib/content/homepage-types";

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
    <section
      className="relative overflow-hidden border-b border-border bg-[linear-gradient(180deg,var(--color-primary-subtle)_0%,var(--color-bg)_42%,var(--color-bg)_100%)]"
      aria-labelledby="home-hero-heading"
    >
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-40 bg-[radial-gradient(ellipse_at_top,oklch(0.69_0.12_238/0.18),transparent_70%)]"
        aria-hidden
      />
      <div className="relative mx-auto grid w-full max-w-7xl gap-10 px-6 py-12 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] lg:items-stretch lg:gap-12 lg:py-16">
        <div className="flex flex-col justify-center animate-fade-up">
          <p className="font-display text-sm font-semibold tracking-tight text-primary">
            {SITE_NAME}
          </p>
          <h1
            id="home-hero-heading"
            className="mt-3 max-w-xl text-balance font-display text-[clamp(2.25rem,5vw+0.5rem,3.5rem)] font-semibold leading-[1.08] tracking-[-0.03em] text-ink"
          >
            {heroHeadline}
          </h1>
          <p className="mt-4 max-w-lg text-pretty text-lg text-ink-secondary">
            {heroDescription}
          </p>
          <div className="mt-7 max-w-xl">
            <ShopSearchForm variant="hero" />
          </div>
          <div className="mt-5 flex flex-wrap gap-3">
            <AppAnchor
              href={PRACTICE_SIGNUP}
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-[background-color,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:bg-primary-hover active:scale-[0.98] motion-reduce:transform-none"
            >
              Become a member
            </AppAnchor>
            <AppAnchor
              href="/products"
              className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg/80 px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Browse catalog
            </AppAnchor>
            <AppAnchor
              href="/categories"
              className="inline-flex h-11 items-center justify-center rounded-md border border-border bg-bg/80 px-5 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Shop by category
            </AppAnchor>
            <AppAnchor
              href="#shop-by-practice"
              className="inline-flex h-11 items-center justify-center px-2 font-display text-sm font-medium text-primary transition-colors hover:underline"
            >
              Shop by practice
            </AppAnchor>
          </div>
          <p className="mt-3 max-w-xl text-sm text-ink-secondary">
            Free for practices. Save the products you buy and request your pricing.
          </p>
        </div>

        {heroPromo.enabled && (
          <aside
            className="relative min-h-[300px] overflow-hidden rounded-xl border border-border bg-ink text-bg animate-fade-up [animation-delay:120ms] lg:min-h-[380px]"
            aria-label="Featured promotion"
          >
            {promoImage ? (
              <Image
                src={promoImage}
                alt={heroPromo.imageAlt ?? heroPromo.headline}
                fill
                sizes="(max-width: 1024px) 100vw, 520px"
                className="object-cover opacity-45 transition-transform duration-700 ease-[var(--ease-out)] hover:scale-[1.03] motion-reduce:transition-none motion-reduce:hover:scale-100"
                priority
              />
            ) : (
              <div
                className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,oklch(0.58_0.16_162/0.35),transparent_55%),linear-gradient(160deg,oklch(0.28_0.04_230),oklch(0.18_0.03_230))]"
                aria-hidden
              />
            )}
            <div className="relative flex h-full flex-col justify-end p-6 sm:p-8">
              {heroPromo.eyebrow && (
                <p className="font-display text-xs font-semibold uppercase tracking-wide text-accent">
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
              <AppAnchor
                href={promoHref}
                className="mt-6 inline-flex w-fit items-center justify-center rounded-md bg-accent px-5 py-2.5 font-display text-sm font-semibold text-bg transition-[opacity,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:opacity-90 active:scale-[0.98] motion-reduce:transform-none"
              >
                {heroPromo.ctaLabel}
              </AppAnchor>
            </div>
          </aside>
        )}
      </div>
    </section>
  );
}
