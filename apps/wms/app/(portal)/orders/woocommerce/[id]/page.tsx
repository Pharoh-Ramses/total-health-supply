"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useParams } from "next/navigation";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { BackLink, Card, PageSkeleton, Panel } from "@/components/panels";
import {
  Badge,
  Empty,
  linkClass,
  money,
  secondaryButton,
  when,
} from "@/components/ui";
import { totalsRows } from "@/lib/order-totals";

type Detail = NonNullable<FunctionReturnType<typeof api.wooOrders.detail>>;
type Address = Detail["billing"];

const SOURCE: Record<string, string> = {
  woocommerce: "WooCommerce",
  square: "THS website, Square checkout",
  storefront: "THS website",
};

const cell = "py-2.5 pr-4";
const head = "py-2 pr-4 font-medium";

export default function WooOrderDetail() {
  const { id } = useParams<{ id: Id<"storefrontOrders"> }>();
  const data = useQuery(api.wooOrders.detail, { orderId: id });
  if (data === undefined) return <PageSkeleton label="Loading order" />;
  if (!data)
    return (
      <div className="space-y-3">
        <Empty>This order does not exist.</Empty>
        <Link href="/orders/woocommerce" className={linkClass}>
          Back to WooCommerce orders
        </Link>
      </div>
    );
  const woo = data.source === "woocommerce";
  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <BackLink href="/orders/woocommerce">WooCommerce orders</BackLink>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight tabular-nums">
            Order #{data.number}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 font-display text-sm text-ink-secondary">
            <Badge tone={data.status.tone}>{data.status.label}</Badge>
            <span className="text-border-strong" aria-hidden="true">
              ·
            </span>
            <span className="tabular-nums">Placed {when(data.createdAt)}</span>
            <span className="text-border-strong" aria-hidden="true">
              ·
            </span>
            <span>{SOURCE[data.source] ?? data.source}</span>
          </div>
        </div>
        {data.adminUrl ? (
          <a
            className={`${secondaryButton} gap-1.5 self-start sm:self-auto`}
            href={data.adminUrl}
            target="_blank"
            rel="noreferrer"
          >
            Open in WooCommerce
            <svg viewBox="0 0 16 16" className="size-3.5" aria-hidden="true">
              <path
                d="M6 3.5h6.5V10M12.5 3.5L4 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        ) : null}
      </header>

      <p className="rounded-lg bg-surface px-5 py-3 font-display text-sm text-ink-secondary">
        {woo
          ? "This order is history read from WooCommerce. It does not reserve stock or enter fulfillment."
          : "This is the shopper's order on the THS website. Its warehouse work is on the matching fulfillment order."}
        {data.status.sale ? null : (
          <>
            {" "}
            Its status is {data.status.label.toLowerCase()}, so its lines are
            not counted in sales.
          </>
        )}
      </p>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          <LinesPanel data={data} />
        </div>
        <aside className="space-y-6" aria-label="Order details">
          <CustomerCard data={data} />
          <AddressCard data={data} />
          <PaymentCard data={data} />
          {data.customerNote ? (
            <Card title="Customer note">
              <p className="whitespace-pre-line text-[15px] leading-relaxed text-ink">
                {data.customerNote}
              </p>
            </Card>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function LinesPanel({ data }: { data: Detail }) {
  const units = data.lines.reduce((sum, line) => sum + line.quantity, 0);
  const unmatched = data.lines.filter((line) => line.skuId === null).length;
  return (
    <Panel
      title="Items"
      description={`${data.lines.length.toLocaleString()} ${data.lines.length === 1 ? "line" : "lines"}, ${units.toLocaleString()} ${units === 1 ? "unit" : "units"}.${unmatched > 0 ? ` ${unmatched === 1 ? "One line has" : `${unmatched} lines have`} no matching SKU in the warehouse, so ${unmatched === 1 ? "it is" : "they are"} not in any SKU's sales.` : ""}`}
    >
      <div className="overflow-x-auto px-5">
        <table className="w-full text-left font-display text-sm">
          <caption className="sr-only">Order lines</caption>
          <thead className="border-b border-border text-xs text-muted">
            <tr>
              <th scope="col" className={head}>
                Product
              </th>
              <th scope="col" className={`${head} text-right`}>
                Qty
              </th>
              <th
                scope="col"
                className={`${head} hidden whitespace-nowrap text-right sm:table-cell`}
              >
                Unit price
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Total
              </th>
            </tr>
          </thead>
          <tbody>
            {data.lines.map((line) => (
              <tr
                key={line._id}
                className={`border-b border-border ${line.skuId ? "relative hover:bg-surface" : ""}`}
              >
                <td className={cell}>
                  {line.skuId ? (
                    <Link
                      href={`/inventory/${line.skuId}`}
                      className="line-clamp-2 text-ink after:absolute after:inset-0 hover:text-primary"
                    >
                      {line.title}
                    </Link>
                  ) : (
                    <span className="line-clamp-2 text-ink-secondary">
                      {line.title}
                    </span>
                  )}
                  <span className="mt-0.5 flex flex-wrap items-center gap-2 text-xs tabular-nums text-muted">
                    {line.sku || "No SKU"}
                    {line.skuId ? null : (
                      <Badge tone="neutral">No matching SKU</Badge>
                    )}
                    <span className="sm:hidden">
                      {money(line.unitPrice)} each
                    </span>
                  </span>
                </td>
                <td
                  className={`${cell} text-right font-semibold tabular-nums text-ink`}
                >
                  {line.quantity.toLocaleString()}
                </td>
                <td
                  className={`${cell} hidden text-right tabular-nums text-ink-secondary sm:table-cell`}
                >
                  {money(line.unitPrice)}
                </td>
                <td className="py-2.5 text-right tabular-nums text-ink">
                  {money(line.lineTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <dl className="ml-auto grid max-w-sm grid-cols-[1fr_auto] gap-x-6 gap-y-1.5 px-5 pb-5 pt-4 font-display text-sm tabular-nums">
        {totalsRows(data.totals).map((row) => (
          <div
            key={row.label}
            className={`col-span-2 grid grid-cols-subgrid ${row.kind === "total" ? "mt-1 border-t border-border pt-2 font-semibold text-ink" : row.kind === "note" ? "text-muted" : "text-ink-secondary"}`}
          >
            <dt>{row.label}</dt>
            <dd className="text-right">
              {row.amount < 0 ? `−${money(-row.amount)}` : money(row.amount)}
            </dd>
          </div>
        ))}
      </dl>
      {data.totals.currency !== "USD" ? (
        <p className="px-5 pb-5 font-display text-xs text-muted">
          Amounts are in {data.totals.currency}.
        </p>
      ) : null}
    </Panel>
  );
}

function CustomerCard({ data }: { data: Detail }) {
  const { customer, billing } = data;
  return (
    <Card title="Customer">
      <div className="space-y-1 font-display text-sm">
        <p className="font-medium text-ink">{data.customerName}</p>
        {billing.company && billing.company !== data.customerName ? (
          <p className="text-ink-secondary">{billing.company}</p>
        ) : null}
        {data.email ? (
          <a
            className={`${linkClass} block break-all`}
            href={`mailto:${data.email}`}
          >
            {data.email}
          </a>
        ) : null}
        {billing.phone ? (
          <a
            className={`${linkClass} block tabular-nums`}
            href={`tel:${billing.phone}`}
          >
            {billing.phone}
          </a>
        ) : null}
      </div>
      {customer ? (
        <div className="mt-4 space-y-1 border-t border-border pt-3 font-display text-sm">
          <p className="tabular-nums text-ink-secondary">
            {customer.ordersCount.toLocaleString()}{" "}
            {customer.ordersCount === 1 ? "order" : "orders"} counted as
            sales, {money(customer.totalSpent)} spent after refunds.
          </p>
          <Link href={`/users/${customer._id}`} className={linkClass}>
            View this person
          </Link>
        </div>
      ) : null}
    </Card>
  );
}

function addressLines(address: Address): string[] {
  const name = `${address.firstName} ${address.lastName}`.trim();
  const place = [
    address.city,
    [address.state, address.postcode].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  return [
    name,
    address.company ?? "",
    address.address1,
    address.address2 ?? "",
    place,
    address.country === "US" ? "" : address.country,
  ].filter((line) => line.trim() !== "");
}

function sameAddress(a: Address, b: Address): boolean {
  return addressLines(a).join("\n") === addressLines(b).join("\n");
}

function AddressBlock({ title, address }: { title: string; address: Address }) {
  const lines = addressLines(address);
  return (
    <div>
      <h3 className="text-xs text-muted">{title}</h3>
      {address.address1.trim() === "" ? (
        <p className="mt-1 text-ink-secondary">No address given.</p>
      ) : (
        <address className="mt-1 not-italic text-ink">
          {lines.map((line) => (
            <span key={line} className="block">
              {line}
            </span>
          ))}
        </address>
      )}
    </div>
  );
}

function AddressCard({ data }: { data: Detail }) {
  const same = sameAddress(data.shipping, data.billing);
  return (
    <Card title="Addresses">
      <div className="grid gap-4 font-display text-sm sm:grid-cols-2 lg:grid-cols-1">
        <AddressBlock title="Ship to" address={data.shipping} />
        {same ? (
          <div>
            <h3 className="text-xs text-muted">Bill to</h3>
            <p className="mt-1 text-ink-secondary">Same as ship to.</p>
          </div>
        ) : (
          <AddressBlock title="Bill to" address={data.billing} />
        )}
      </div>
    </Card>
  );
}

function PaymentCard({ data }: { data: Detail }) {
  const rows: Array<[string, string]> = [
    ["Method", data.payment.methodTitle ?? "Not recorded"],
    ["Paid", data.payment.paidAt ? when(data.payment.paidAt) : "Not paid"],
  ];
  if (data.completedAt) rows.push(["Completed", when(data.completedAt)]);
  if (data.modifiedAt) rows.push(["Last changed", when(data.modifiedAt)]);
  return (
    <Card title="Payment">
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 font-display text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="col-span-2 grid grid-cols-subgrid">
            <dt className="text-muted">{label}</dt>
            <dd className="tabular-nums text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
