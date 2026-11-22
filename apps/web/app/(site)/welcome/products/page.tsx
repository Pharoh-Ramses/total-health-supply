import Link from "next/link";
import { redirect } from "next/navigation";

import { SavedProductsEditor } from "@/components/welcome/saved-products-editor";
import { WelcomeShell } from "@/components/welcome/welcome-shell";
import { welcomeRedirect, type WelcomeStep } from "@/lib/members/onboarding";
import { getMemberStatus, getSavedProductItems } from "@/lib/members/queries";

type PageProps = { searchParams: Promise<{ brought?: string }> };

export default async function WelcomeProductsPage({ searchParams }: PageProps) {
  const [{ brought }, status] = await Promise.all([searchParams, getMemberStatus()]);
  const to = welcomeRedirect("products", status);
  if (to || status.kind !== "member") redirect(to ?? "/welcome");

  const products = await getSavedProductItems(status.saved);
  const broughtCount = Number(brought);
  const stepLinks: Partial<Record<WelcomeStep, string>> = {
    ...(status.signup !== null ? { practice: "/welcome?edit=1" } : {}),
    pricing: "/welcome/pricing",
  };

  return (
    <WelcomeShell
      step="products"
      stepLinks={stepLinks}
      title="Save the products you buy"
      description="Your saved products are what we price for your practice. Add the ones you order regularly."
    >
      {Number.isInteger(broughtCount) && broughtCount > 0 ? (
        <p className="mb-6 rounded-md border border-border bg-surface px-4 py-3 font-display text-sm text-ink-secondary">
          We brought over {broughtCount} {broughtCount === 1 ? "product" : "products"} you saved on this device.
        </p>
      ) : null}
      <SavedProductsEditor products={products} />
      <div className="mt-10 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-6">
        <div className="flex flex-wrap items-center gap-3">
          {products.length > 0 ? (
            <>
              <Link
                href="/welcome/pricing"
                className="inline-flex h-12 items-center justify-center rounded-md bg-primary px-6 font-display text-base font-medium text-bg transition-colors hover:bg-primary-hover"
              >
                Continue to pricing
              </Link>
              <Link
                href="/account"
                className="inline-flex h-12 items-center rounded-md px-4 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
              >
                Skip for now
              </Link>
            </>
          ) : (
            <Link
              href="/account"
              className="inline-flex h-12 items-center justify-center rounded-md bg-primary px-6 font-display text-base font-medium text-bg transition-colors hover:bg-primary-hover"
            >
              Skip to account
            </Link>
          )}
        </div>
        {status.signup !== null ? (
          <Link
            href="/welcome?edit=1"
            className="inline-flex h-12 items-center rounded-md px-3 font-display text-sm font-medium text-ink-secondary transition-colors hover:bg-surface hover:text-ink"
          >
            Back to practice details
          </Link>
        ) : null}
      </div>
    </WelcomeShell>
  );
}
