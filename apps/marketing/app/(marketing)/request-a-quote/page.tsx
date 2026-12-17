import { PRACTICE_SIGNUP } from "@/lib/nav-config";
import type { Metadata } from "next";

import { AppAnchor } from "@/components/app-anchor";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { IntakeAvailability } from "@/components/intake/intake-availability";
import { QuoteForm } from "@/components/intake/quote-form";
import { quotePrefill } from "@/lib/quote-prefill";
import { buildPageMetadata } from "@/lib/seo/metadata";

const TITLE = "Request pricing";
const DESCRIPTION =
  "Ask Total Health Supply for a quote for your organization. It is not an order, a stock reservation, or an agreed price.";

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const metadata: Metadata = buildPageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/request-a-quote",
});

export default async function RequestQuotePage({ searchParams }: PageProps) {
  const { practiceContext, line } = quotePrefill(await searchParams);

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
        <div
          aria-label="Account and inquiry routing"
          className="mb-10 grid gap-5 rounded-lg border border-border bg-surface p-5 sm:grid-cols-2 sm:gap-6"
        >
          <div className="space-y-2">
            <h2 className="font-display text-sm font-semibold text-ink">
              Existing or joining practices
            </h2>
            <p className="text-pretty text-sm text-ink-secondary">
              Sign in for existing account ordering, or register for member pricing and account onboarding.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
              <AppAnchor
                href={PRACTICE_SIGNUP}
                className="font-display text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                Become a member
              </AppAnchor>
              <AppAnchor
                href="/sign-in"
                className="font-display text-sm font-medium text-ink-secondary underline-offset-4 hover:text-primary hover:underline"
              >
                Sign in
              </AppAnchor>
            </div>
          </div>

          <div className="space-y-2 border-t border-border pt-4 sm:border-l sm:border-t-0 sm:pl-6 sm:pt-0">
            <h2 className="font-display text-sm font-semibold text-ink">
              Buying for yourself?
            </h2>
            <p className="text-pretty text-sm text-ink-secondary">
              Individuals looking for self-pay supply options or insurance benefits review can use our patient form.
            </p>
            <div className="pt-1">
              <AppAnchor
                href="/individual-supplies"
                className="font-display text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                Individual supply inquiry
              </AppAnchor>
            </div>
          </div>
        </div>

        <IntakeAvailability line={line}>
          <QuoteForm
            key={JSON.stringify([practiceContext, line])}
            practiceContext={practiceContext}
            line={line}
            sourcePath="/request-a-quote"
          />
        </IntakeAvailability>
      </section>
    </>
  );
}
