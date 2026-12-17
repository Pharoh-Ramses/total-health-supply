import Link from "next/link";
import { api } from "@ths/backend/api";
import { OrderHistoryFilters } from "@/components/account/order-history-filters";
import { PortalFrame } from "@/components/account/portal-frame";
import { PortalOrders } from "@/components/account/portal-orders";
import { ZoneLink } from "@/components/zone-link";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";
import {
  orderHistoryHref,
  readOrderHistoryParams,
} from "@/lib/commerce/order-history";

const pageLink =
  "inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline";

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const portal = await getAccountPortal();
  if (portal.kind === "signed_out_of_shop")
    return (
      <PortalFrame title="Orders" personal>
        {null}
      </PortalFrame>
    );
  const { values, cursor, active, filter } = readOrderHistoryParams(
    await searchParams,
  );
  const client = await accountClient();
  const orders = await client.query(api.account.orders, {
    paginationOpts: { numItems: 15, cursor },
    filter,
  });
  const practice = portal.kind === "client";
  // A sparse search can stop before it fills a page; older orders remain to check.
  const searching = !orders.isDone && orders.page.length === 0;
  return (
    <PortalFrame
      title="Orders"
      personal
      description={
        practice
          ? "Orders you placed and your practice’s orders, with invoices and delivery details."
          : "Your orders, with invoices and delivery details."
      }
    >
      <OrderHistoryFilters values={values} active={active} />
      <section
        className="overflow-hidden rounded-xl border border-border bg-bg"
        aria-label="Order history"
      >
        <PortalOrders
          orders={orders.page}
          empty={emptyState({ searching, older: cursor !== null, active, practice })}
        />
      </section>
      {cursor || !orders.isDone ? (
        <nav aria-label="Order pages" className="mt-4 flex flex-wrap gap-x-5">
          {cursor ? (
            <Link href={orderHistoryHref(values)} className={pageLink}>
              ← Newest orders
            </Link>
          ) : null}
          {!orders.isDone ? (
            <Link
              href={orderHistoryHref(values, orders.continueCursor)}
              className={pageLink}
            >
              Older orders →
            </Link>
          ) : null}
        </nav>
      ) : null}
      <p className="mt-5 max-w-2xl text-sm leading-6 text-ink-secondary">
        Missing an order? Verify the email on your receipt in{" "}
        <Link href="/account/settings" className="font-semibold text-primary hover:underline">
          Profile &amp; security
        </Link>
        . If the address changed or you share it with someone else,{" "}
        <ZoneLink href="/contact" className="font-semibold text-primary hover:underline">
          contact customer care
        </ZoneLink>
        {" "}with the order number. Never send your password or payment details.
      </p>
    </PortalFrame>
  );
}

function emptyState({
  searching,
  older,
  active,
  practice,
}: {
  searching: boolean;
  older: boolean;
  active: boolean;
  practice: boolean;
}) {
  if (searching)
    return (
      <p className="text-sm leading-6 text-ink-secondary">
        No matches in these orders yet. Continue with older orders to keep
        searching.
      </p>
    );
  if (older)
    return (
      <p className="text-sm leading-6 text-ink-secondary">
        No older orders{active ? " match your search" : ""}.
      </p>
    );
  if (active)
    return (
      <>
        <h3 className="text-sm font-semibold">No orders match your search</h3>
        <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-ink-secondary">
          Try another order number or SKU, or widen the dates.
        </p>
        <Link href="/account/orders" className={`mt-3 ${pageLink}`}>
          Clear search
        </Link>
      </>
    );
  if (practice) return undefined;
  return (
    <>
      <h3 className="text-sm font-semibold">Your orders belong here</h3>
      <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-ink-secondary">
        Once you place an order, you can follow it, view its invoice, and order
        the supplies again.
      </p>
      <Link href="/products" className={`mt-3 ${pageLink}`}>
        Browse products →
      </Link>
    </>
  );
}
