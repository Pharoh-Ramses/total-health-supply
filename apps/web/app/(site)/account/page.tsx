import Link from "next/link";
import { api } from "@ths/backend/api";
import { AccountIcon } from "@/components/account/account-icon";
import { PortalFrame } from "@/components/account/portal-frame";
import { PortalOrders } from "@/components/account/portal-orders";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";

export default async function AccountPage() {
  const portal = await getAccountPortal();
  if (portal.kind !== "client")
    return <PortalFrame title="Purchasing overview">{null}</PortalFrame>;
  const client = await accountClient();
  const [orders, catalog, team] = await Promise.all([
    client.query(api.account.orders, {
      paginationOpts: { numItems: 5, cursor: null },
    }),
    client.query(api.account.catalog, {}),
    client.query(api.account.team, {}),
  ]);
  const saved = catalog.rows.filter((row) => row.saved).length;
  const negotiated = catalog.rows.filter(
    (row) => row.price.kind === "negotiated",
  ).length;
  const requested = catalog.rows.filter(
    (row) => row.price.kind === "requested",
  ).length;

  return (
    <PortalFrame
      title="Purchasing overview"
      description={`Welcome back, ${portal.me.name}. Here is your practice's purchasing activity.`}
    >
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-secondary">
          Keep your practice stocked and your purchasing in one place.
        </p>
        <Link
          href="/products"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-bg transition-colors hover:bg-primary-hover"
        >
          <AccountIcon name="products" /> Browse products
        </Link>
      </div>
      <div className="mb-7 grid divide-y divide-border overflow-hidden rounded-xl border border-border bg-bg sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        {[
          {
            value: saved,
            label: "Saved products",
            hint: "Your practice's supplies",
            filter: "saved",
          },
          {
            value: negotiated,
            label: "Negotiated prices",
            hint: "Set for your practice",
            filter: "negotiated",
          },
          {
            value: requested,
            label: "In review",
            hint: "Product pricing requested",
            filter: "requested",
          },
        ].map((item) => (
          <Link
            key={item.filter}
            href={`/account/products?filter=${item.filter}`}
            className="flex items-center gap-4 p-5 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2"
          >
            <span className="text-3xl font-semibold tabular-nums tracking-tight">
              {item.value}
            </span>
            <span>
              <span className="block text-xs font-semibold text-ink">
                {item.label}
              </span>
              <span className="mt-1 block text-xs text-muted">{item.hint}</span>
            </span>
          </Link>
        ))}
      </div>
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_280px]">
        <section
          className="min-w-0 overflow-hidden rounded-xl border border-border bg-bg"
          aria-labelledby="recent-orders-heading"
        >
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-4 sm:px-6">
            <div>
              <h2
                id="recent-orders-heading"
                className="text-base font-semibold"
              >
                Recent orders
              </h2>
              <p className="mt-1 text-xs text-muted">
                Orders placed by you and your team.
              </p>
            </div>
            <Link
              href="/account/orders"
              className="inline-flex min-h-11 shrink-0 items-center gap-2 text-xs font-semibold text-primary hover:underline"
            >
              View all <AccountIcon name="arrow" />
            </Link>
          </div>
          <PortalOrders orders={orders.page} />
        </section>
        <div className="space-y-5">
          <section className="rounded-xl border border-border bg-bg p-5 sm:p-6">
            <span className="mb-4 inline-flex size-10 items-center justify-center rounded-lg bg-primary-subtle text-primary">
              <AccountIcon name="products" className="size-5" />
            </span>
            <h2 className="text-base font-semibold">Your product pricing</h2>
            <p className="mt-2 text-sm leading-6 text-ink-secondary">
              Build a list of supplies and request pricing for your practice.
            </p>
            {catalog.request ? (
              <div className="my-4 rounded-lg border border-primary/20 bg-primary-subtle p-3 text-xs leading-5">
                <p className="font-semibold text-primary">
                  {catalog.request.skuCount}{" "}
                  {catalog.request.skuCount === 1 ? "product" : "products"}{" "}
                  {catalog.request.status === "open" ? "in review" : "reviewed"}
                </p>
                <p className="mt-1 text-ink-secondary">
                  Requested{" "}
                  {new Date(catalog.request.requestedAt).toLocaleDateString(
                    "en-US",
                    { month: "short", day: "numeric" },
                  )}
                  .{" "}
                  {catalog.request.status === "open"
                    ? "Our team is reviewing your list."
                    : "View your current product prices."}
                </p>
              </div>
            ) : (
              <p className="my-4 rounded-lg bg-surface p-3 text-xs leading-5 text-ink-secondary">
                {saved
                  ? "Your saved products are ready for a pricing request."
                  : "Save your first product to start your practice list."}
              </p>
            )}
            <Link
              href="/account/products"
              className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border px-4 text-xs font-semibold transition-colors hover:bg-surface"
            >
              Manage products <AccountIcon name="arrow" />
            </Link>
          </section>
          <section className="rounded-xl border border-border bg-bg p-5">
            <div className="flex items-start gap-3">
              <AccountIcon
                name="team"
                className="mt-0.5 size-5 shrink-0 text-primary"
              />
              <div>
                <h2 className="text-sm font-semibold">Purchasing together</h2>
                <p className="mt-1 text-xs leading-5 text-ink-secondary">
                  {team.length}{" "}
                  {team.length === 1 ? "person orders" : "people order"} for
                  your practice.
                </p>
                <Link
                  href="/account/team"
                  className="mt-1 inline-flex min-h-11 items-center text-xs font-semibold text-primary hover:underline"
                >
                  Manage your team →
                </Link>
              </div>
            </div>
          </section>
        </div>
      </div>
      <section className="mt-6 rounded-xl border border-border bg-bg px-5 py-5 sm:px-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <AccountIcon
              name="repeat"
              className="mt-0.5 size-5 shrink-0 text-primary"
            />
            <div>
              <h2 className="text-sm font-semibold">
                Ready for another order?
              </h2>
              <p className="mt-1 text-sm leading-6 text-ink-secondary">
                Open a previous order to buy the same supplies again. Review
                your cart before checkout.
              </p>
            </div>
          </div>
          <Link
            href="/account/orders"
            className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-lg border border-border px-4 text-xs font-semibold transition-colors hover:bg-surface"
          >
            Find an order <AccountIcon name="arrow" />
          </Link>
        </div>
      </section>
    </PortalFrame>
  );
}
