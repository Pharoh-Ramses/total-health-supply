import Link from "next/link";
import { api } from "@ths/backend/api";
import { PortalFrame } from "@/components/account/portal-frame";
import { PortalOrders } from "@/components/account/portal-orders";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";
export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ cursor?: string }>;
}) {
  const portal = await getAccountPortal();
  if (portal.kind !== "client")
    return <PortalFrame title="Orders">{null}</PortalFrame>;
  const { cursor } = await searchParams;
  const client = await accountClient();
  const orders = await client.query(api.account.orders, {
    paginationOpts: { numItems: 15, cursor: cursor ?? null },
  });
  return (
    <PortalFrame
      title="Orders"
      description="Your practice’s orders, with invoices and delivery details."
    >
      <PortalOrders orders={orders.page} />
      <nav aria-label="Order pages" className="mt-6 flex gap-5">
        {cursor && (
          <Link href="/account/orders" className="text-primary">
            Newest orders
          </Link>
        )}
        {!orders.isDone && (
          <Link
            className="text-primary"
            href={`/account/orders?cursor=${encodeURIComponent(orders.continueCursor)}`}
          >
            Older orders →
          </Link>
        )}
      </nav>
    </PortalFrame>
  );
}
