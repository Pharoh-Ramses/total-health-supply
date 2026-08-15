import type { Metadata } from "next";

import { AccountShell } from "@/components/account/account-shell";
import { CustomerUnmatched } from "@/components/account/customer-unmatched";
import { OrderList } from "@/components/account/order-list";
import { OrderSourceLegend } from "@/components/account/order-source-badge";
import { getCustomerSession } from "@/lib/commerce/customer-session";
import { getOrdersForCustomer } from "@/lib/payload/commerce-queries";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Orders",
};

type OrdersPageProps = {
  searchParams: Promise<{ page?: string }>;
};

export default async function AccountOrdersPage({ searchParams }: OrdersPageProps) {
  const session = await getCustomerSession();
  const params = await searchParams;
  const page = Math.max(1, Number.parseInt(params.page ?? "1", 10) || 1);

  if (!session.matched) {
    return (
      <AccountShell
        title="Orders"
        description="View your order history and reorder past purchases."
      >
        <CustomerUnmatched email={session.email} />
      </AccountShell>
    );
  }

  const { orders, total, totalPages } = await getOrdersForCustomer(
    session.customer.id,
    session.email,
    { page, limit: 10 },
  );

  return (
    <AccountShell
      title="Orders"
      description={`${total} ${total === 1 ? "order" : "orders"} in your account history — Square sandbox, live Square, and imported store orders together.`}
    >
      <div className="mb-4">
        <OrderSourceLegend />
      </div>

      <OrderList
        orders={orders}
        emptyMessage="No orders yet. Complete a checkout and it will appear here automatically."
      />

      {totalPages > 1 ? (
        <nav
          aria-label="Orders pagination"
          className="mt-6 flex items-center justify-between gap-4"
        >
          {page > 1 ? (
            <Link
              href={`/account/orders?page=${page - 1}`}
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
              href={`/account/orders?page=${page + 1}`}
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
