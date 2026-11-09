import type { Metadata } from "next";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { QuoteForm } from "@/components/intake/quote-form";
import { buildPageMetadata } from "@/lib/seo/metadata";

const TITLE = "Request pricing";
const DESCRIPTION =
  "Ask Total Health Supply to price supplies for your organization. The request is recorded for staff. It is not an order, a reserved quantity, or an agreed price.";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = buildPageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/request-a-quote",
});

export default async function RequestQuotePage({ searchParams }: PageProps) {
  const params = await searchParams;
  const practiceContext = firstParam(params.practice);
  const productContext = firstParam(params.product);

  return (
    <>
      <section className="border-b border-border bg-[linear-gradient(180deg,var(--color-primary-subtle)_0%,var(--color-bg)_100%)]">
        <div className="mx-auto w-full max-w-7xl px-6 py-14 lg:py-20">
          <Breadcrumbs items={[{ name: "Home", href: "/" }, { name: "Request pricing" }]} />
          <p className="font-display text-sm font-semibold tracking-tight text-primary">Pricing</p>
          <h1 className="mt-3 max-w-2xl text-balance font-display text-[clamp(2rem,4vw+0.5rem,3rem)] font-semibold leading-tight tracking-[-0.03em] text-ink">
            Request pricing
          </h1>
          <p className="mt-5 max-w-2xl text-pretty text-lg text-ink-secondary">{DESCRIPTION}</p>
        </div>
      </section>
      <section className="mx-auto w-full max-w-3xl px-6 py-14 lg:py-20">
        <QuoteForm practiceContext={practiceContext} productContext={productContext} />
      </section>
    </>
  );
}

function firstParam(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.trim().slice(0, 200) ?? "";
}
