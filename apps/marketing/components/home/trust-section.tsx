import Image from "next/image";

import type { HomepageContent } from "@/lib/content/homepage-types";

type TrustSectionProps = {
  headline: string;
  imageUrl?: string | null;
  imageAlt?: string | null;
  stats: HomepageContent["trustStats"];
};

export function TrustSection({
  headline,
  imageUrl,
  imageAlt,
  stats,
}: TrustSectionProps) {
  return (
    <section
      className="mx-auto w-full max-w-7xl px-6 py-16"
      aria-labelledby="trust-heading"
    >
      <div className="grid gap-10 lg:grid-cols-2 lg:items-center lg:gap-16">
        {imageUrl && (
          <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-border bg-surface">
            <Image
              src={imageUrl}
              alt={imageAlt ?? "Total Health Supply operations"}
              fill
              sizes="(max-width: 1024px) 100vw, 560px"
              className="object-cover"
            />
          </div>
        )}

        <div>
          <h2
            id="trust-heading"
            className="font-display text-[clamp(1.75rem,3vw,2.25rem)] font-semibold leading-tight tracking-[-0.02em] text-ink"
          >
            {headline}
          </h2>
          <p className="mt-4 max-w-xl text-pretty text-ink-secondary">
            Account support, published pricing, and stock status so purchasing
            teams can restock without chasing product codes.
          </p>
          <dl className="mt-8 grid gap-6 sm:grid-cols-2">
            {stats.map((stat) => (
              <div key={stat.label} className="border-t border-border pt-4">
                <dt className="font-display text-3xl font-semibold tracking-tight text-primary">
                  {stat.value}
                </dt>
                <dd className="mt-1 font-display text-sm text-ink-secondary">
                  {stat.label}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}
