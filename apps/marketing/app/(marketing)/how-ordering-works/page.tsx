import type { Metadata } from "next";

import { AppAnchor } from "@/components/app-anchor";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { ORDERING_STEPS, ORDERING_SUMMARY, ORDERING_TITLE } from "@/lib/ordering";
import { buildPageMetadata } from "@/lib/seo/metadata";

export const metadata: Metadata = buildPageMetadata({
  title: ORDERING_TITLE,
  description: ORDERING_SUMMARY,
  path: "/how-ordering-works",
});

export default function HowOrderingWorksPage() {
  return (
    <>
      <section className="border-b border-border bg-[linear-gradient(180deg,var(--color-primary-subtle)_0%,var(--color-bg)_100%)]">
        <div className="mx-auto w-full max-w-7xl px-6 py-14 lg:py-20">
          <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: ORDERING_TITLE }]} />
          <p className="font-display text-sm font-semibold tracking-tight text-primary">Ordering</p>
          <h1 className="mt-3 max-w-2xl text-balance font-display text-[clamp(2rem,4vw+0.5rem,3rem)] font-semibold leading-tight tracking-[-0.03em] text-ink">
            {ORDERING_TITLE}
          </h1>
          <p className="mt-5 max-w-2xl text-pretty text-lg text-ink-secondary">{ORDERING_SUMMARY}</p>
        </div>
      </section>
      <section className="mx-auto w-full max-w-3xl px-6 py-14 lg:py-20">
        <ol className="space-y-8">
          {ORDERING_STEPS.map((step, index) => (
            <li key={step.title} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-4">
              <span
                aria-hidden
                className="inline-flex size-8 items-center justify-center rounded-full bg-primary-subtle font-display text-sm font-semibold text-primary"
              >
                {index + 1}
              </span>
              <div>
                <h2 className="font-display text-xl font-semibold text-ink">{step.title}</h2>
                <p className="mt-2 text-pretty text-ink-secondary">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-10 flex flex-wrap gap-3">
          <AppAnchor
            href="/products"
            className="inline-flex h-11 items-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg"
          >
            Shop supplies
          </AppAnchor>
          <AppAnchor
            href="/request-a-quote"
            className="inline-flex h-11 items-center rounded-md border border-border px-5 font-display text-sm font-medium text-ink"
          >
            Request pricing
          </AppAnchor>
          <AppAnchor
            href="/contact"
            className="inline-flex h-11 items-center px-2 font-display text-sm font-medium text-primary hover:underline"
          >
            Contact customer care
          </AppAnchor>
        </div>
      </section>
    </>
  );
}
