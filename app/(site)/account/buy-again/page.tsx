import type { Metadata } from "next";
import Link from "next/link";

import { AccountShell } from "@/components/account/account-shell";
import { BuyAgainList } from "@/components/account/buy-again-list";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { getPurchasesForCustomer } from "@/lib/payload/commerce-queries";

export const metadata: Metadata = {
  title: "Buy again",
};

type BuyAgainPageProps = {
  searchParams: Promise<{ page?: string }>;
};

export default async function BuyAgainPage({ searchParams }: BuyAgainPageProps) {
  const session = await getCustomerSession();
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  if (!session.matched) {
    return (
      <AccountShell
        title="Buy again"
        description="Reorder items from your purchase history."
      >
        <CustomerUnmatched email={session.email} />
      </AccountShell>
    );
  }

  const { purchases, total, totalPages } = await getPurchasesForCustomer(
    session.customer.id,
    session.email,
    { page, limit: 12 },
  );

  return (
    <AccountShell
      title="Buy again"
      description={`${total} ${total === 1 ? "item" : "items"} in your purchase history.`}
    >
      <BuyAgainList purchases={purchases} />

      {totalPages > 1 ? (
        <nav
          aria-label="Buy again pagination"
          className="mt-6 flex items-center justify-between gap-4"
        >
          {page > 1 ? (
            <Link
              href={`/account/buy-again?page=${page - 1}`}
              className="font-display text-sm font-medium text-primary hover:underline"
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          <p className="font-display text-sm text-muted">
            Page {page} of {totalPages}
          </p>
          {page < totalPages ? (
            <Link
              href={`/account/buy-again?page=${page + 1}`}
              className="font-display text-sm font-medium text-primary hover:underline"
            >
              Next
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </AccountShell>
  );
}
