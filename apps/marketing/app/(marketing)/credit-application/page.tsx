import type { Metadata } from "next";

import { Breadcrumbs } from "@/components/breadcrumbs";
import { CreditApplicationForm } from "@/components/intake/credit-application-form";
import { IntakeAvailability } from "@/components/intake/intake-availability";
import { buildPageMetadata } from "@/lib/seo/metadata";

const TITLE = "Business credit application";
const DESCRIPTION =
  "Apply for a Total Health Supply business credit account with bank and trade references. Submitting records an application for review and does not approve credit terms or authorize unpaid shipments.";

export const metadata: Metadata = buildPageMetadata({
  title: TITLE,
  description: DESCRIPTION,
  path: "/credit-application",
});

export default function CreditApplicationPage() {
  return (
    <>
      <section className="border-b border-border bg-[linear-gradient(180deg,var(--color-primary-subtle)_0%,var(--color-bg)_100%)]">
        <div className="mx-auto w-full max-w-7xl px-6 py-14 lg:py-20">
          <Breadcrumbs
            items={[
              { name: "Home", href: "/" },
              { name: "Credit application" },
            ]}
          />
          <p className="font-display text-sm font-semibold tracking-tight text-primary">
            Business accounts
          </p>
          <h1 className="mt-3 max-w-2xl text-balance font-display text-[clamp(2rem,4vw+0.5rem,3rem)] font-semibold leading-tight tracking-[-0.03em] text-ink">
            Business credit application
          </h1>
          <p className="mt-5 max-w-2xl text-pretty text-lg text-ink-secondary">
            {DESCRIPTION}
          </p>
        </div>
      </section>

      <section className="mx-auto w-full max-w-3xl px-6 py-14 lg:py-20">
        <IntakeAvailability>
          <CreditApplicationForm sourcePath="/credit-application" />
        </IntakeAvailability>
      </section>
    </>
  );
}
