import Link from "next/link";
import { api } from "@ths/backend/api";
import { PortalFrame } from "@/components/account/portal-frame";
import { PortalOrders } from "@/components/account/portal-orders";
import { accountClient, getAccountPortal } from "@/lib/commerce/account";
export default async function AccountPage() {
  const portal = await getAccountPortal();
  if (portal.kind !== "client")
    return <PortalFrame title="Your account">{null}</PortalFrame>;
  const client = await accountClient();
  const [orders, catalog, team] = await Promise.all([
    client.query(api.account.orders, {
      paginationOpts: { numItems: 5, cursor: null },
    }),
    client.query(api.account.catalog, {}),
    client.query(api.account.team, {}),
  ]);
  const next =
    portal.client.membership === "declined"
      ? {
          title: "Let us help with your membership",
          text: "Contact customer care to discuss your practice membership and next steps.",
          href: "/contact",
          label: "Contact customer care",
        }
      : portal.client.membership === "pending"
      ? {
          title: "Your practice is under review",
          text: "Keep building your product list while our team reviews your membership.",
          href: "/account/practice",
          label: "View practice",
        }
      : !catalog.request
        ? {
            title: "Make your product list work for you",
            text: "Save the supplies your practice uses and request your negotiated pricing.",
            href: "/account/products",
            label: "Explore your products",
          }
        : {
            title: "Better together",
            text: "Invite a colleague so your team can order for the same practice.",
            href: "/account/team",
            label: "Manage your team",
          };
  return (
    <PortalFrame
      title={portal.client.name}
      description={`Welcome back, ${portal.me.name}. Everything your practice needs, in one place.`}
    >
      <section className="mb-8 rounded-2xl bg-primary p-7 text-white sm:p-9">
        <p className="text-xs uppercase tracking-widest opacity-80">
          Your next step
        </p>
        <h2 className="mt-3 font-display text-2xl font-semibold">
          {next.title}
        </h2>
        <p className="mt-2 max-w-lg text-sm opacity-90">{next.text}</p>
        <Link
          className="mt-5 inline-flex rounded-md bg-white px-4 py-2 text-sm font-semibold text-primary"
          href={next.href}
        >
          {next.label} →
        </Link>
      </section>
      <div className="mb-10 grid gap-4 sm:grid-cols-3">
        {[
          {
            href: "/account/products",
            value: catalog.rows.length,
            label: "Products & pricing",
          },
          { href: "/account/team", value: team.length, label: "Team members" },
          {
            href: "/account/practice",
            value: portal.client.membership,
            label: "Practice membership",
          },
        ].map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="rounded-xl border border-border p-5 transition hover:border-primary"
          >
            <p className="font-display text-2xl font-semibold capitalize">
              {card.value}
            </p>
            <p className="mt-2 text-sm text-ink-secondary">{card.label} →</p>
          </Link>
        ))}
      </div>
      <div className="mb-4 flex justify-between">
        <h2 className="font-display text-lg font-semibold">Recent orders</h2>
        <Link href="/account/orders" className="text-sm text-primary">
          All orders →
        </Link>
      </div>
      <PortalOrders orders={orders.page} />
    </PortalFrame>
  );
}
