import Image from "next/image";
import { AppAnchor } from "@/components/app-anchor";

import type { PromoCard } from "@/lib/content/homepage-types";

type PromotionsSectionProps = {
  headline: string;
  promotions: PromoCard[];
};

export function PromotionsSection({
  headline,
  promotions,
}: PromotionsSectionProps) {
  const active = promotions.filter((promo) => promo.enabled);
  if (active.length === 0) return null;

  return (
    <section
      className="border-b border-border bg-bg"
      aria-labelledby="promotions-heading"
    >
      <div className="mx-auto w-full max-w-7xl px-6 py-14">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <h2
            id="promotions-heading"
            className="font-display text-2xl font-semibold text-ink sm:text-3xl"
          >
            {headline}
          </h2>
          <AppAnchor
            href="/products"
            className="font-display text-sm font-medium text-primary hover:underline"
          >
            Shop full catalog
          </AppAnchor>
        </div>

        <ul className="mt-8 grid gap-5 lg:grid-cols-2">
          {active.map((promo) => {
            const href =
              promo.ctaHref ??
              (promo.product?.slug
                ? `/products/${promo.product.slug}`
                : "/products");
            const featured = promo.emphasis === "featured";

            return (
              <li
                key={`${promo.headline}-${href}`}
                className={
                  featured && active.length > 1 ? "lg:col-span-2" : undefined
                }
              >
                <article
                  className={`relative overflow-hidden rounded-xl border border-border ${
                    featured
                      ? "bg-ink text-bg"
                      : "bg-surface"
                  }`}
                >
                  <div
                    className={`relative grid gap-0 ${
                      promo.imageUrl || featured
                        ? "md:grid-cols-[1.1fr_0.9fr]"
                        : ""
                    }`}
                  >
                    <div className="flex flex-col justify-center p-6 sm:p-8">
                      {promo.eyebrow && (
                        <p
                          className={`font-display text-xs font-semibold uppercase tracking-wide ${
                            featured ? "text-accent" : "text-primary"
                          }`}
                        >
                          {promo.eyebrow}
                        </p>
                      )}
                      <h3 className="mt-2 font-display text-xl font-semibold tracking-tight sm:text-2xl">
                        {promo.headline}
                      </h3>
                      {promo.description && (
                        <p
                          className={`mt-3 max-w-xl text-pretty text-sm sm:text-base ${
                            featured ? "text-bg/85" : "text-ink-secondary"
                          }`}
                        >
                          {promo.description}
                        </p>
                      )}
                      <AppAnchor
                        href={href}
                        className={`mt-6 inline-flex w-fit items-center justify-center rounded-md px-5 py-2.5 font-display text-sm font-semibold transition-[opacity,transform] duration-[var(--duration-fast)] ease-[var(--ease-out)] hover:opacity-90 active:scale-[0.98] motion-reduce:transform-none ${
                          featured
                            ? "bg-accent text-bg"
                            : "bg-primary text-bg hover:bg-primary-hover"
                        }`}
                      >
                        {promo.ctaLabel}
                      </AppAnchor>
                    </div>

                    {promo.imageUrl && (
                      <div className="relative min-h-[180px] md:min-h-full">
                        <Image
                          src={promo.imageUrl}
                          alt={promo.imageAlt ?? promo.headline}
                          fill
                          sizes="(max-width: 768px) 100vw, 40vw"
                          className={`object-cover ${featured ? "opacity-50" : ""}`}
                        />
                      </div>
                    )}
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
