import Link from "next/link";
import { redirect } from "next/navigation";

import { SavedProductsEditor } from "@/components/welcome/saved-products-editor";
import { WelcomeShell } from "@/components/welcome/welcome-shell";
import { welcomeRedirect } from "@/lib/members/onboarding";
import { getMemberStatus, getSavedProductItems } from "@/lib/members/queries";

type PageProps = { searchParams: Promise<{ brought?: string }> };

export default async function WelcomeProductsPage({ searchParams }: PageProps) {
  const [{ brought }, status] = await Promise.all([searchParams, getMemberStatus()]);
  const to = welcomeRedirect("products", status);
  if (to || status.kind !== "member") redirect(to ?? "/welcome");

  const products = await getSavedProductItems(status.saved);
  const broughtCount = Number(brought);

  return (
    <WelcomeShell
      step="products"
      title="Save the products you buy"
      description="Your saved products are what we price for your practice. Add the ones you order regularly."
    >
      {Number.isInteger(broughtCount) && broughtCount > 0 ? (
        <p className="mb-6 rounded-md border border-border bg-surface px-4 py-3 font-display text-sm text-ink-secondary">
          We brought over {broughtCount} {broughtCount === 1 ? "product" : "products"} you saved on this device.
        </p>
      ) : null}
      <SavedProductsEditor products={products} />
      <div className="mt-10 flex flex-wrap items-center gap-3 border-t border-border pt-6">
        <Link
          href="/welcome/pricing"
          className="inline-flex h-12 items-center justify-center rounded-md bg-primary px-6 font-display text-base font-medium text-bg transition-colors hover:bg-primary-hover"
        >
          Continue
        </Link>
      </div>
    </WelcomeShell>
  );
}
