import { AppAnchor } from "@/components/app-anchor";

import type { SolutionKit } from "@/lib/content/practice-solution-types";

type SolutionKitsProps = {
  headline: string;
  kits: SolutionKit[];
};

export function SolutionKits({ headline, kits }: SolutionKitsProps) {
  if (kits.length === 0) return null;

  return (
    <section className="border-t border-border bg-bg">
      <div className="mx-auto w-full max-w-7xl px-6 py-16">
        <h2 className="font-display text-2xl font-semibold text-ink sm:text-3xl">
          {headline}
        </h2>
        <ul className="mt-10 grid gap-6 md:grid-cols-2">
          {kits.map((kit, index) => (
            <li
              key={kit.id ?? `${kit.title}-${index}`}
              className="rounded-lg border border-border bg-surface/30 p-6"
            >
              <h3 className="font-display text-lg font-semibold text-ink">
                {kit.title}
              </h3>
              {kit.description && (
                <p className="mt-3 text-pretty text-ink-secondary">
                  {kit.description}
                </p>
              )}
              {kit.products.length > 0 && (
                <ul className="mt-5 space-y-2 border-t border-border pt-4">
                  {kit.products.map((product) => (
                    <li key={product.id}>
                      <AppAnchor
                        href={`/products/${product.slug}`}
                        className="font-display text-sm font-medium text-primary transition-colors hover:text-primary-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-bg"
                      >
                        {product.title}
                      </AppAnchor>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
