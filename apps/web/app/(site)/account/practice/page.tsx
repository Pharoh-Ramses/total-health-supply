import type { Metadata } from "next";
import Link from "next/link";

import { AccountShell } from "@/components/account/account-shell";
import { SavedProductsEditor } from "@/components/welcome/saved-products-editor";
import { RequestPricing } from "@/components/welcome/request-pricing";
import { formatOrderDate } from "@/lib/commerce/format";
import type { Member } from "@/lib/members/onboarding";
import { getMemberStatus, getSavedProductItems } from "@/lib/members/queries";

export const metadata: Metadata = {
  title: "Practice",
};

const MEMBERSHIP_COPY: Record<Member["client"]["membership"], { label: string; detail: string }> = {
  pending: {
    label: "Membership pending",
    detail: "Our team reviews each new practice. You can keep saving products and request pricing meanwhile.",
  },
  approved: { label: "Member", detail: "Your practice is an approved member." },
  declined: {
    label: "Membership declined",
    detail: "Our team could not approve this practice. Contact customer care if you have questions.",
  },
};

function productCount(count: number) {
  return `${count} ${count === 1 ? "product" : "products"}`;
}

function priceRequestLine(request: Member["priceRequest"]): string {
  if (!request) return "You have not requested pricing yet.";
  const when = formatOrderDate(new Date(request.requestedAt).toISOString());
  return request.status === "open"
    ? `Requested ${when} for ${productCount(request.skuCount)}. Our team is reviewing it.`
    : `Your request from ${when} for ${productCount(request.skuCount)} has been priced.`;
}

export default async function AccountPracticePage() {
  const status = await getMemberStatus();

  if (status.kind === "none") {
    return (
      <AccountShell title="Practice" description="Your practice's membership, saved products, and pricing.">
        <div className="rounded-lg border border-border bg-surface px-6 py-10 text-center">
          <p className="font-display text-sm text-ink">This account is not linked to a practice yet.</p>
          <p className="mt-2 text-sm text-ink-secondary">
            Membership is free. Tell us about your practice to save products and request pricing.
          </p>
          <Link
            href="/welcome"
            className="mt-4 inline-flex font-display text-sm font-medium text-primary hover:underline"
          >
            Become a member
          </Link>
        </div>
      </AccountShell>
    );
  }

  const products = await getSavedProductItems(status.saved);
  const membership = MEMBERSHIP_COPY[status.client.membership];

  return (
    <AccountShell title="Practice" description="Your practice's membership, saved products, and pricing.">
      <div className="space-y-10">
        <section className="flex flex-wrap items-start justify-between gap-4 rounded-lg border border-border bg-surface p-5">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-semibold text-ink">{status.client.name}</h2>
            <p className="mt-1 font-display text-sm font-medium text-ink">{membership.label}</p>
            <p className="mt-1 max-w-xl text-sm text-ink-secondary">{membership.detail}</p>
          </div>
          {status.canEditProfile ? (
            <Link
              href="/welcome?edit=1"
              className="inline-flex h-9 items-center rounded-md border border-border bg-bg px-3.5 font-display text-sm font-medium text-ink transition-colors hover:border-border-strong"
            >
              Edit practice details
            </Link>
          ) : null}
        </section>

        <section aria-labelledby="pricing-heading" className="space-y-3">
          <h2 id="pricing-heading" className="font-display text-base font-semibold text-ink">
            Pricing
          </h2>
          <p className="text-sm text-ink-secondary">{priceRequestLine(status.priceRequest)}</p>
          {status.saved.length > 0 ? (
            <RequestPricing count={status.saved.length} />
          ) : (
            <p className="text-sm text-ink-secondary">Save at least one product to request pricing.</p>
          )}
        </section>

        <SavedProductsEditor products={products} />
      </div>
    </AccountShell>
  );
}
