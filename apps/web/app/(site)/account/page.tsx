import Link from "next/link";
import { api } from "@ths/backend/api";
import { AccountIcon } from "@/components/account/account-icon";
import { PortalFrame } from "@/components/account/portal-frame";
import { PortalOrders } from "@/components/account/portal-orders";
import { PersonalShoppingLinks } from "@/components/account/returning-customer";
import { ZoneLink } from "@/components/zone-link";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";
import { formatMoneyFromCents } from "@/lib/square/money";

export default async function AccountPage() {
  const portal = await getAccountPortal();
  if (portal.kind === "signed_out_of_shop")
    return <PortalFrame title="Purchasing overview">{null}</PortalFrame>;
  const client = await accountClient();
  if (portal.kind !== "client") {
    const orders = await client.query(api.account.orders, {
      paginationOpts: { numItems: 1, cursor: null },
    });
    const [latest] = orders.page;
    return (
      <PortalFrame
        personal
        title="Your account"
        description="You can view orders and manage addresses without setting up a practice."
      >
        <section className="overflow-hidden rounded-xl border border-border bg-bg">
          <div className="px-5 py-4 sm:px-6">
            <h2 className="font-semibold">{latest ? "Your latest order" : "Looking for an earlier order?"}</h2>
            {!latest && (
              <p className="mt-2 text-sm leading-6 text-ink-secondary">
                Verify the email address on your receipt in{" "}
                <Link href="/account/settings" className="font-semibold text-primary hover:underline">Profile &amp; security</Link>.
                If the order is still missing,{" "}
                <ZoneLink href="/contact" className="font-semibold text-primary hover:underline">contact customer care</ZoneLink>
                {" "}with the order number.
              </p>
            )}
            <PersonalShoppingLinks />
          </div>
          {latest && (
            <>
              <PortalOrders orders={orders.page} />
              <div className="border-t border-border px-5 py-3 sm:px-6">
                <Link
                  href={`/account/orders/${latest._id}#items`}
                  className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-bg hover:bg-primary-hover"
                >
                  Review items &amp; buy again
                </Link>
              </div>
            </>
          )}
        </section>
      </PortalFrame>
    );
  }
  const [orders, catalog, team, credit] = await Promise.all([
    client.query(api.account.orders, {
      paginationOpts: { numItems: 5, cursor: null },
    }),
    client.query(api.account.catalog, {}),
    client.query(api.account.team, {}),
    client.query(api.account.creditTerms, {}),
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
      actions={
        <Link
          href="/products"
          className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-bg transition-colors hover:bg-primary-hover"
        >
          <AccountIcon name="products" /> Browse products
        </Link>
      }
    >
      <div className="mb-7 grid grid-cols-3 divide-x divide-border overflow-hidden rounded-xl border border-border bg-bg">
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
            className="flex min-w-0 flex-col gap-1 p-3 transition-colors hover:bg-surface focus-visible:outline-2 focus-visible:outline-primary focus-visible:-outline-offset-2 sm:flex-row sm:items-center sm:gap-4 sm:p-5"
          >
            <span className="text-2xl font-semibold tabular-nums tracking-tight sm:text-3xl">
              {item.value}
            </span>
            <span className="min-w-0">
              <span className="block text-xs font-semibold text-ink">
                {item.label}
              </span>
              <span className="mt-1 hidden text-xs text-muted sm:block">
                {item.hint}
              </span>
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
          {credit?.terms ? (
            <section className="rounded-xl border border-border bg-bg p-5 sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-semibold">
                  Net {credit.terms.netDays} credit
                </h2>
                <span className="font-display text-xs font-medium text-primary">
                  {credit.terms.pastDueCount > 0
                    ? "Past due"
                    : credit.terms.status === "paused"
                      ? "Paused"
                      : "Active"}
                </span>
              </div>
              <p className="mt-3 font-display text-2xl font-semibold tabular-nums text-ink">
                {formatMoneyFromCents(credit.terms.availableCents)}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                available of {formatMoneyFromCents(credit.terms.limitCents)}{" "}
                limit · {formatMoneyFromCents(credit.terms.usedCents)} unpaid
              </p>
              <Link
                href="/account/payments"
                className="mt-4 flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border px-4 text-xs font-semibold transition-colors hover:bg-surface"
              >
                Track credit &amp; invoices <AccountIcon name="arrow" />
              </Link>
            </section>
          ) : null}
          <section className="rounded-xl border border-border bg-bg p-5 sm:p-6">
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
    </PortalFrame>
  );
}
