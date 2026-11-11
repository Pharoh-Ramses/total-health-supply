import Link from "next/link";
import { redirect } from "next/navigation";

import { RequestPricing } from "@/components/welcome/request-pricing";
import { WelcomeShell } from "@/components/welcome/welcome-shell";
import { welcomeRedirect } from "@/lib/members/onboarding";
import { getMemberStatus } from "@/lib/members/queries";

export default async function WelcomePricingPage() {
  const status = await getMemberStatus();
  const to = welcomeRedirect("pricing", status);
  if (to || status.kind !== "member") redirect(to ?? "/welcome");

  const count = status.saved.length;

  return (
    <WelcomeShell
      step="pricing"
      title="Request your pricing"
      description="Our team sets member prices on the products you saved. Request it now, or later from your account."
    >
      {count === 0 ? (
        <div className="rounded-lg border border-border bg-surface px-5 py-4">
          <p className="font-display text-sm text-ink">Pricing needs at least one saved product.</p>
          <p className="mt-1 text-sm text-ink-secondary">Save the products your practice buys, then come back to request pricing.</p>
          <Link
            href="/welcome/products"
            className="mt-3 inline-flex font-display text-sm font-medium text-primary hover:underline"
          >
            Save products
          </Link>
        </div>
      ) : (
        <RequestPricing count={count} notNowHref="/account" />
      )}
    </WelcomeShell>
  );
}
