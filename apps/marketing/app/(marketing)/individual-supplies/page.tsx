import { PRACTICE_SIGNUP } from "@/lib/nav-config";
import type { Metadata } from "next";

import { AppAnchor } from "@/components/app-anchor";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { IndividualInterestForm } from "@/components/intake/individual-interest-form";
import { IntakeAvailability } from "@/components/intake/intake-availability";
import { buildPageMetadata } from "@/lib/seo/metadata";

const TITLE = "Individual supplies";
const DESCRIPTION =
  "Ask Total Health Supply about self-pay medical supplies or insurance benefits review for individual patients. Submitting records an inquiry for our team and does not verify coverage or place an order.";

export const metadata: Metadata = buildPageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/individual-supplies",
});

export default function IndividualSuppliesPage() {
  return (
    <>
      <section className="border-b border-border bg-[linear-gradient(180deg,var(--color-primary-subtle)_0%,var(--color-bg)_100%)]">
        <div className="mx-auto w-full max-w-7xl px-6 py-14 lg:py-20">
          <Breadcrumbs
            items={[
              { name: "Home", href: "/" },
              { name: "Individual supplies" },
            ]}
          />
          <p className="font-display text-sm font-semibold tracking-tight text-primary">
            Individual care
          </p>
          <h1 className="mt-3 max-w-2xl text-balance font-display text-[clamp(2rem,4vw+0.5rem,3rem)] font-semibold leading-tight tracking-[-0.03em] text-ink">
            Individual supply inquiry
          </h1>
          <p className="mt-5 max-w-2xl text-pretty text-lg text-ink-secondary">
            {DESCRIPTION}
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-3xl px-6 py-14 lg:py-20">
        <div className="mb-10 flex flex-col gap-2 rounded-lg border border-border bg-surface p-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-pretty text-sm text-ink-secondary">
            Purchasing for a clinic, pharmacy, or care facility?
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <AppAnchor
              href="/request-a-quote"
              className="font-display text-sm font-medium text-primary underline-offset-4 hover:underline"
            >
              Request pricing
            </AppAnchor>
            <AppAnchor
              href={PRACTICE_SIGNUP}
              className="font-display text-sm font-medium text-ink-secondary underline-offset-4 hover:text-primary hover:underline"
            >
              Become a member
            </AppAnchor>
          </div>
        </div>

        <IntakeAvailability>
          <IndividualInterestForm sourcePath="/individual-supplies" />
        </IntakeAvailability>
      </section>
    </>
  );
}
