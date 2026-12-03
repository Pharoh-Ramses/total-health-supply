import Link from "next/link";
import { redirect } from "next/navigation";

import { RequestPricing } from "@/components/welcome/request-pricing";
import { WelcomeShell } from "@/components/welcome/welcome-shell";
import { welcomeRedirect, type WelcomeStep } from "@/lib/members/onboarding";
import { getMemberStatus } from "@/lib/members/queries";

function productLabel(count: number) {
  return `${count} ${count === 1 ? "product" : "products"}`;
}

export default async function WelcomePricingPage() {
  const status = await getMemberStatus();
  const to = welcomeRedirect("pricing", status);
  if (to || status.kind !== "member") redirect(to ?? "/welcome");

  const count = status.saved.length;
  const openRequest = status.priceRequest?.status === "open" ? status.priceRequest : null;
  const stepLinks: Partial<Record<WelcomeStep, string>> = {
    ...(status.signup !== null ? { practice: "/welcome?edit=1" } : {}),
    products: "/welcome/products",
  };

  return (
    <WelcomeShell
      step="pricing"
      stepLinks={stepLinks}
      title="Request your pricing"
      description="Our team sets member prices on the products you saved. Request it now, or later from your account."
    >
      {openRequest ? (
        <div role="status" className="rounded-lg border border-border bg-surface px-5 py-5">
          <p className="font-display text-base font-semibold text-ink">
            Pricing requested for {productLabel(openRequest.skuCount)}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed text-ink-secondary">
            Sent{" "}
            {new Date(openRequest.requestedAt).toLocaleDateString("en-US", {
              month: "short",
              day: "numeric",
              year: "numeric",
            })}
            . Our team will review your practice and set prices on these products. You can update
            your saved products at any time.
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-3">
            <Link
              href="/account/practice"
              className="inline-flex h-12 items-center justify-center rounded-md bg-primary px-6 font-display text-base font-medium text-bg transition-colors hover:bg-primary-hover"
            >
              Track your application
            </Link>
            <Link
              href="/welcome/products"
              className="inline-flex h-12 items-center rounded-md border border-border bg-bg px-4 font-display text-sm font-medium text-ink transition-colors hover:bg-surface"
            >
              Edit saved products
            </Link>
          </div>
        </div>
      ) : count === 0 ? (
        <div className="rounded-lg border border-border bg-surface px-5 py-5">
          <p className="font-display text-sm font-semibold text-ink">
            Pricing needs at least one saved product.
          </p>
          <p className="mt-1 text-sm text-ink-secondary">
            Save the products your practice buys, then come back to request pricing.
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link
              href="/welcome/products"
              className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 font-display text-sm font-medium text-bg transition-colors hover:bg-primary-hover"
            >
              Save products
            </Link>
            <Link
              href="/account/practice"
              className="inline-flex h-11 items-center rounded-md px-4 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-bg hover:text-ink"
            >
              Track your application
            </Link>
          </div>
        </div>
      ) : (
        <RequestPricing count={count} notNowHref="/account/practice" backHref="/welcome/products" />
      )}
    </WelcomeShell>
  );
}
