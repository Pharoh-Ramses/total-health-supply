import { AppAnchor } from "@/components/app-anchor";

import { IndustryIcon } from "@/components/home/industry-icons";
import type { IndustrySegment } from "@/lib/content/homepage-types";

type IndustryStripProps = {
  segments: IndustrySegment[];
};

export function IndustryStrip({ segments }: IndustryStripProps) {
  if (segments.length === 0) return null;

  return (
    <section
      className="border-b border-border bg-primary-subtle/70"
      aria-labelledby="industry-strip-heading"
    >
      <div className="mx-auto w-full max-w-7xl px-6 py-12">
        <h2
          id="industry-strip-heading"
          className="text-center font-display text-lg font-semibold text-ink sm:text-xl"
        >
          Built for the care settings you run
        </h2>
        <p className="mx-auto mt-2 max-w-2xl text-center text-pretty text-sm text-ink-secondary">
          Wholesale medical supplies for clinics, surgery centers, and facility
          teams that reorder the same SKUs every week.
        </p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {segments.map((segment) => {
            const inner = (
              <>
                <span className="flex size-12 items-center justify-center rounded-full bg-bg text-primary shadow-sm">
                  <IndustryIcon iconKey={segment.iconKey} />
                </span>
                <span className="font-display text-sm font-medium leading-snug text-ink">
                  {segment.title}
                </span>
              </>
            );

            return (
              <li key={segment.title}>
                {segment.href ? (
                  <AppAnchor
                    href={segment.href}
                    className="group flex h-full flex-col items-center gap-3 rounded-xl border border-border/70 bg-bg px-4 py-5 text-center transition-[border-color,box-shadow] hover:border-border-strong hover:shadow-[var(--shadow-dropdown)]"
                  >
                    {inner}
                  </AppAnchor>
                ) : (
                  <div className="flex h-full flex-col items-center gap-3 rounded-xl border border-border/70 bg-bg px-4 py-5 text-center">
                    {inner}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
