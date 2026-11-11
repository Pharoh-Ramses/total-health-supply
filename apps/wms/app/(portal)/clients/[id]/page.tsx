"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { FormEvent, ReactNode } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import {
  BackLink,
  Card,
  CardNotice,
  PageSkeleton,
  Panel,
  Stat,
} from "@/components/panels";
import {
  Badge,
  Empty,
  Field,
  inputClass,
  linkClass,
  money,
  primaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { standing } from "@/lib/client-standing";

type Detail = NonNullable<FunctionReturnType<typeof api.clients.detail>>;

const cell = "py-2.5 pr-4";
const head = "py-2 pr-4 font-medium";

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

export default function ClientDetail() {
  const { id } = useParams<{ id: Id<"clients"> }>();
  const data = useQuery(api.clients.detail, { clientId: id });
  if (data === undefined) return <PageSkeleton label="Loading client" />;
  if (!data)
    return (
      <div className="space-y-3">
        <Empty>This client does not exist.</Empty>
        <Link href="/clients" className={linkClass}>
          Back to clients
        </Link>
      </div>
    );
  const { label, tone } = standing(data);
  const stats = data.orderStats;
  return (
    <div className="space-y-6">
      <header>
        <BackLink href="/clients">Clients</BackLink>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight [text-wrap:balance]">
          {data.name}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 font-display text-sm text-ink-secondary">
          <Badge tone={tone}>{label}</Badge>
          {stats ? (
            <>
              <Dot />
              <span className="tabular-nums">
                Ordering since {day(stats.firstOrderAt)}
              </span>
            </>
          ) : null}
        </div>
      </header>

      {stats ? (
        <dl className="grid grid-cols-2 gap-4 rounded-lg bg-surface px-5 py-4 font-display sm:grid-cols-4">
          <Stat label="Orders" value={stats.orderCount.toLocaleString()} />
          <Stat label="Spent after refunds" value={money(stats.totalSpent)} />
          <Stat label="Last order" value={day(stats.lastOrderAt)} />
          <Stat
            label="Negotiated prices"
            value={data.prices.length.toLocaleString()}
          />
        </dl>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {data.storefront ? <WholesalePanel slug={data.slug} /> : null}
          {data.membership ? (
            <>
              <PricesPanel data={data} />
              <ProductsPanel data={data} />
            </>
          ) : null}
          <OrdersPanel data={data} />
        </div>
        <aside className="space-y-6" aria-label="Client details">
          {data.membership ? (
            <>
              <CompanyCard data={data} />
              <MembershipCard membership={data.membership} />
              <UsersCard data={data} />
            </>
          ) : null}
          {data.contacts.length > 0 ? <ContactsCard data={data} /> : null}
          {data.shipTo.length > 0 ? <ShipToCard data={data} /> : null}
        </aside>
      </div>
    </div>
  );
}

function Dot() {
  return (
    <span className="text-border-strong" aria-hidden="true">
      ·
    </span>
  );
}

function Table({
  caption,
  head: columns,
  children,
}: {
  caption: string;
  head: Array<[label: string, className?: string]>;
  children: ReactNode;
}) {
  return (
    <div className="overflow-x-auto px-5 pb-2">
      <table className="w-full text-left font-display text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="border-b border-border text-xs text-muted">
          <tr>
            {columns.map(([text, className]) => (
              <th key={text} scope="col" className={`${head} ${className ?? ""}`}>
                {text}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function ProductCell({
  skuId,
  sku,
  title,
}: {
  skuId: Id<"skus"> | null;
  sku: string;
  title: string;
}) {
  return (
    <td className={cell}>
      {skuId ? (
        <Link
          href={`/inventory/${skuId}`}
          className="line-clamp-2 text-ink hover:text-primary"
        >
          {title}
        </Link>
      ) : (
        <span className="line-clamp-2 text-ink-secondary">{title}</span>
      )}
      <span className="mt-0.5 block text-xs tabular-nums text-muted">
        {sku || "No SKU"}
      </span>
    </td>
  );
}

function PricesPanel({ data }: { data: Detail }) {
  return (
    <Panel
      title="Negotiated prices"
      description="From order history, each SKU's latest paid price when it is below today's THS retail. With no retail history, a price below retail may also be a retail increase since that order, so check the order date. A staff-set price is never replaced by order history."
    >
      {data.prices.length === 0 ? (
        <p className="px-5 pb-5 font-display text-sm text-ink-secondary">
          This client has paid retail for everything it bought.
        </p>
      ) : (
        <Table
          caption="Negotiated prices"
          head={[
            ["Product"],
            ["Price", "text-right"],
            ["Retail", "hidden text-right sm:table-cell"],
            ["Below retail", "text-right"],
            ["Source", "hidden md:table-cell"],
          ]}
        >
          {data.prices.map((price) => (
            <tr key={price._id} className="border-b border-border">
              <ProductCell skuId={price.skuId} sku={price.sku} title={price.title} />
              <td className={`${cell} text-right font-semibold tabular-nums text-ink`}>
                {money(price.unitPrice)}
              </td>
              <td className={`${cell} hidden text-right tabular-nums text-ink-secondary sm:table-cell`}>
                {money(price.retailPrice)}
              </td>
              <td className={`${cell} text-right tabular-nums text-ink-secondary`}>
                {price.percentBelowRetail === null
                  ? "—"
                  : `${price.percentBelowRetail.toFixed(1)}%`}
              </td>
              <td className="hidden py-2.5 text-ink-secondary md:table-cell">
                {price.basis.kind === "staff" ? (
                  <Badge tone="info">Set by staff</Badge>
                ) : (
                  <span className="whitespace-nowrap tabular-nums">
                    <Link
                      href={`/orders/woocommerce/${price.basis.orderId}`}
                      className={linkClass}
                    >
                      #{price.orderNumber ?? "order"}
                    </Link>{" "}
                    <span className="text-muted">
                      {day(price.basis.orderedAt)}
                    </span>
                  </span>
                )}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function ProductsPanel({ data }: { data: Detail }) {
  return (
    <Panel
      title="Products bought"
      description="Every product on this client's orders that count as sales, most recently ordered first."
    >
      {data.products.length === 0 ? (
        <p className="px-5 pb-5 font-display text-sm text-ink-secondary">
          No sale orders yet.
        </p>
      ) : (
        <Table
          caption="Products bought"
          head={[
            ["Product"],
            ["Orders", "hidden text-right sm:table-cell"],
            ["Units", "text-right"],
            ["Last price", "text-right"],
            ["Last ordered", "hidden md:table-cell"],
          ]}
        >
          {data.products.map((product) => (
            <tr key={product.skuId ?? product.sku} className="border-b border-border">
              <ProductCell skuId={product.skuId} sku={product.sku} title={product.title} />
              <td className={`${cell} hidden text-right tabular-nums text-ink-secondary sm:table-cell`}>
                {product.orders.toLocaleString()}
              </td>
              <td className={`${cell} text-right font-semibold tabular-nums text-ink`}>
                {product.units.toLocaleString()}
              </td>
              <td className={`${cell} text-right tabular-nums text-ink-secondary`}>
                {product.lastPrice === 0 ? "Free" : money(product.lastPrice)}
              </td>
              <td className="hidden whitespace-nowrap py-2.5 tabular-nums text-ink-secondary md:table-cell">
                {day(product.lastOrderedAt)}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function OrdersPanel({ data }: { data: Detail }) {
  return (
    <Panel
      title="Orders"
      description={
        data.orders.length === 0
          ? undefined
          : "Every WooCommerce order that names this client's company. Only completed, processing, and on-hold orders count toward totals and prices."
      }
    >
      {data.orders.length === 0 ? (
        <p className="px-5 pb-5 font-display text-sm text-ink-secondary">
          No WooCommerce orders name this client.
        </p>
      ) : (
        <Table
          caption="Orders"
          head={[
            ["Order"],
            ["Placed by", "hidden md:table-cell"],
            ["Total", "text-right"],
            ["Status"],
          ]}
        >
          {data.orders.map((order) => (
            <tr key={order._id} className="relative border-b border-border hover:bg-surface">
              <td className={cell}>
                <Link
                  href={`/orders/woocommerce/${order._id}`}
                  className="font-medium tabular-nums text-ink after:absolute after:inset-0 hover:text-primary"
                >
                  #{order.number}
                </Link>
                <span className="block text-xs tabular-nums text-muted">
                  {day(order.createdAt)}
                </span>
              </td>
              <td className={`${cell} hidden max-w-64 md:table-cell`}>
                <span className="block truncate text-ink">{order.placedBy}</span>
                {order.email && order.email !== order.placedBy ? (
                  <span className="block truncate text-xs text-muted">{order.email}</span>
                ) : null}
              </td>
              <td className={`${cell} whitespace-nowrap text-right font-medium tabular-nums text-ink`}>
                {money(order.total)}
              </td>
              <td className="py-2.5">
                <Badge tone={order.status.tone}>{order.status.label}</Badge>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

function CompanyCard({ data }: { data: Detail }) {
  const company = data.company;
  const address = company?.address;
  const others = data.companyNames.filter((name) => name !== data.name);
  return (
    <Card title="Company">
      <div className="space-y-3 font-display text-sm">
        {address ? (
          <address className="not-italic text-ink">
            <span className="block">{address.address1}</span>
            {address.address2 ? <span className="block">{address.address2}</span> : null}
            <span className="block">
              {[address.city, [address.state, address.postcode].filter(Boolean).join(" ")]
                .filter(Boolean)
                .join(", ")}
            </span>
            {address.country !== "US" ? <span className="block">{address.country}</span> : null}
          </address>
        ) : (
          <p className="text-ink-secondary">No billing address on a sale order.</p>
        )}
        {company?.phone || company?.email ? (
          <div className="space-y-1">
            {company.phone ? (
              <a className={`${linkClass} block tabular-nums`} href={`tel:${company.phone}`}>
                {company.phone}
              </a>
            ) : null}
            {company.email ? (
              <a className={`${linkClass} block break-all`} href={`mailto:${company.email}`}>
                {company.email}
              </a>
            ) : null}
          </div>
        ) : null}
        {others.length > 0 ? (
          <div className="border-t border-border pt-3">
            <h3 className="text-xs text-muted">Also ordered as</h3>
            <ul className="mt-1 space-y-0.5 text-ink">
              {others.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="text-xs text-muted">
          From the billing details of the latest sale order.
        </p>
      </div>
    </Card>
  );
}

function MembershipCard({
  membership,
}: {
  membership: NonNullable<Detail["membership"]>;
}) {
  const line =
    membership.status === "approved"
      ? membership.basis === "order_history"
        ? `Approved ${day(membership.approvedAt)} from order history, because THS already sold to this client.`
        : `Approved by staff ${day(membership.approvedAt)}.`
      : membership.status === "pending"
        ? `Requested ${day(membership.requestedAt)}, waiting on staff.`
        : `Declined ${day(membership.declinedAt)}.`;
  return (
    <Card title="Membership">
      <p className="font-display text-sm text-ink-secondary">{line}</p>
    </Card>
  );
}

function UsersCard({ data }: { data: Detail }) {
  return (
    <Card title="Users">
      {data.users.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">
          No storefront customer orders for this client. Staff who order for
          a client are never its users.
        </p>
      ) : (
        <ul className="space-y-3 font-display text-sm">
          {data.users.map((user) => (
            <li key={user._id}>
              <p className="font-medium text-ink">{user.name}</p>
              {user.email !== user.name ? (
                <a className={`${linkClass} block break-all`} href={`mailto:${user.email}`}>
                  {user.email}
                </a>
              ) : null}
              <p className="text-xs tabular-nums text-muted">
                {user.ordersCount.toLocaleString()}{" "}
                {user.ordersCount === 1 ? "sale order" : "sale orders"},{" "}
                {money(user.totalSpent)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function ContactsCard({ data }: { data: Detail }) {
  return (
    <Card title="Contacts">
      <ul className="space-y-3 font-display text-sm">
        {data.contacts.map((contact) => (
          <li key={[contact.name, contact.email, contact.phone].join("|")}>
            <p className="font-medium text-ink">{contact.name || "No name"}</p>
            {contact.email ? (
              <a className={`${linkClass} block break-all`} href={`mailto:${contact.email}`}>
                {contact.email}
              </a>
            ) : null}
            {contact.phone ? (
              <a className={`${linkClass} block tabular-nums`} href={`tel:${contact.phone}`}>
                {contact.phone}
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="mt-3 font-display text-xs text-muted">
        Billing names on this client&apos;s orders, newest first.
      </p>
    </Card>
  );
}

function ShipToCard({ data }: { data: Detail }) {
  return (
    <Card title="Ship-to locations">
      <ul className="space-y-3 font-display text-sm">
        {data.shipTo.map(({ address, orders, lastUsedAt }) => (
          <li key={[address.address1, address.address2, address.postcode].join("|")}>
            <address className="not-italic text-ink">
              {address.company ? <span className="block">{address.company}</span> : null}
              <span className="block">{address.address1}</span>
              {address.address2 ? <span className="block">{address.address2}</span> : null}
              <span className="block">
                {[address.city, [address.state, address.postcode].filter(Boolean).join(" ")]
                  .filter(Boolean)
                  .join(", ")}
              </span>
            </address>
            <p className="text-xs tabular-nums text-muted">
              {orders.toLocaleString()} {orders === 1 ? "order" : "orders"}, last{" "}
              {day(lastUsedAt)}
            </p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function WholesalePanel({ slug }: { slug: string }) {
  const prices = useQuery(api.clients.pricesForClient, { clientSlug: slug });
  const command = useCommand();

  async function onPrice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = new FormData(element);
    const outcome = await command.run(
      "client.setWholesalePrice",
      {
        clientSlug: slug,
        sku: String(form.get("sku") ?? ""),
        unitPrice: Number(form.get("unitPrice")),
      },
      () => "Wholesale price saved.",
    );
    if (outcome.ok) element.reset();
  }

  return (
    <Panel
      title="Wholesale prices"
      description="What the warehouse bills this client for each SKU it sells on its own storefront. Never shown to shoppers."
    >
      <form onSubmit={onPrice} className="flex flex-wrap items-end gap-3 px-5 pb-4">
        <Field label="SKU">
          <input name="sku" required className={inputClass} />
        </Field>
        <Field label="Wholesale price">
          <input
            name="unitPrice"
            type="number"
            min={0}
            step="0.01"
            required
            className={inputClass}
          />
        </Field>
        <button className={primaryButton} disabled={command.busy}>
          Set price
        </button>
      </form>
      <div className="px-5">
        <CardNotice notice={command.notice} inline />
      </div>
      {prices === undefined ? (
        <p className="px-5 pb-5 font-display text-sm text-ink-secondary">Loading prices…</p>
      ) : prices.length === 0 ? (
        <p className="px-5 pb-5 font-display text-sm text-ink-secondary">
          No wholesale prices yet.
        </p>
      ) : (
        <Table
          caption="Wholesale prices"
          head={[["SKU"], ["Title"], ["Wholesale", "text-right"]]}
        >
          {prices.map((row) => (
            <tr key={row._id} className="border-b border-border">
              <td className={`${cell} font-medium tabular-nums`}>{row.sku}</td>
              <td className={cell}>{row.title}</td>
              <td className="py-2.5 text-right tabular-nums">{money(row.unitPrice)}</td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}
