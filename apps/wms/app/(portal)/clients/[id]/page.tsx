"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { useRef, type FormEvent, type ReactNode, type RefObject } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { Pager, usePagedRows, type PagedList } from "@/components/paging";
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
  Tabs,
  inputClass,
  linkClass,
  money,
  primaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { standing } from "@/lib/client-standing";

type Detail = NonNullable<FunctionReturnType<typeof api.clients.detail>>;
type Membership = NonNullable<Detail["membership"]>;
type Address = Pick<
  Detail["shipTo"][number]["address"],
  "address1" | "postcode"
>;

const cell = "py-2.5 pr-4";
const head = "py-2 pr-4 font-medium";
const quiet = "px-5 pb-5 font-display text-sm text-ink-secondary";
const PAGE = 25;

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

function folded(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function sameAddress(a: Address, b: Address): boolean {
  return (
    folded(a.address1) === folded(b.address1) &&
    folded(a.postcode) === folded(b.postcode)
  );
}

function joined(membership: Membership): string {
  switch (membership.status) {
    case "approved":
      return membership.basis === "order_history"
        ? "Approved from order history"
        : `Approved by staff ${day(membership.approvedAt)}`;
    case "pending":
      return `Requested ${day(membership.requestedAt)}`;
    case "declined":
      return day(membership.declinedAt);
  }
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
  const home = data.membership ? (data.company?.address ?? null) : null;
  const shipTo = home
    ? data.shipTo.filter(({ address }) => !sameAddress(address, home))
    : data.shipTo;
  const people = peopleOf(data);
  return (
    <div className="space-y-6">
      <header>
        <BackLink href="/clients">Clients</BackLink>
        <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight [text-wrap:balance]">
          {data.name}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-2 font-display text-sm text-ink-secondary">
          <Badge tone={tone}>{label}</Badge>
          {data.membership ? (
            <>
              <Dot />
              <span className="tabular-nums">{joined(data.membership)}</span>
            </>
          ) : null}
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
          <HistoryPanel data={data} />
        </div>
        <aside className="min-w-0 space-y-6" aria-label="Client details">
          {data.membership ? (
            <CompanyCard
              data={data}
              shipsHere={shipTo.length === 0 && data.shipTo.length > 0}
            />
          ) : null}
          {data.membership || people.length > 0 ? (
            <PeopleCard people={people} />
          ) : null}
          {shipTo.length > 0 ? (
            <ShipToCard
              locations={shipTo}
              others={shipTo.length < data.shipTo.length}
            />
          ) : null}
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

type TabProps = { data: Detail; top: RefObject<HTMLElement | null> };

const SECTIONS = {
  orders: {
    label: "Orders",
    description:
      "Only completed, processing, and on-hold orders count toward totals and prices.",
    count: (data: Detail) => data.orders.length,
    Body: OrdersTab,
  },
  prices: {
    label: "Negotiated prices",
    description:
      "Latest paid price per SKU when below today's retail. Check the order date, since a retail increase looks the same.",
    count: (data: Detail) => data.prices.length,
    Body: PricesTab,
  },
  products: {
    label: "Products",
    description: "Products on sale orders, most recent first.",
    count: (data: Detail) => data.products.length,
    Body: ProductsTab,
  },
} satisfies Record<
  string,
  {
    label: string;
    description: string;
    count: (data: Detail) => number;
    Body: (props: TabProps) => ReactNode;
  }
>;

type Section = keyof typeof SECTIONS;

function tabHref(
  pathname: string,
  params: { toString(): string },
  section: Section,
): string {
  const next = new URLSearchParams(params.toString());
  next.delete("page");
  if (section === "orders") next.delete("tab");
  else next.set("tab", section);
  const query = next.toString();
  return query === "" ? pathname : `${pathname}?${query}`;
}

function HistoryPanel({ data }: { data: Detail }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const top = useRef<HTMLElement>(null);
  const sections: Section[] = data.membership
    ? ["orders", "prices", "products"]
    : ["orders"];
  const current = sections.find((id) => id === params.get("tab")) ?? "orders";
  const { label, description, Body } = SECTIONS[current];
  return (
    <section
      ref={top}
      aria-label="Client history"
      className="scroll-mt-4 rounded-lg border border-border bg-bg"
    >
      <div className="px-5 pb-4 pt-5">
        {sections.length > 1 ? (
          <Tabs
            label="Client history"
            items={sections.map((id) => ({
              href: tabHref(pathname, params, id),
              label: SECTIONS[id].label,
              active: id === current,
              count: SECTIONS[id].count(data),
            }))}
          />
        ) : (
          <h2 className="font-display text-lg font-semibold">{label}</h2>
        )}
        <p
          className={`${sections.length > 1 ? "mt-3" : "mt-1"} max-w-[65ch] font-display text-sm text-ink-secondary`}
        >
          {description}
        </p>
      </div>
      <Body data={data} top={top} />
    </section>
  );
}

function TabPager({
  list,
  noun,
  top,
}: {
  list: PagedList<unknown>;
  noun: readonly [one: string, many: string];
  top: RefObject<HTMLElement | null>;
}) {
  return (
    <div className="px-5 pb-4 pt-2 empty:hidden">
      <Pager list={list} noun={noun} top={top} />
    </div>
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
              <th
                key={text}
                scope="col"
                className={`${head} ${className ?? ""}`}
              >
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

function PricesTab({ data, top }: TabProps) {
  const list = usePagedRows(data.prices, { size: PAGE });
  if (data.prices.length === 0)
    return (
      <p className={quiet}>
        This client has paid retail for everything it bought.
      </p>
    );
  return (
    <>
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
        {list.rows?.map((price) => (
          <tr key={price._id} className="border-b border-border">
            <ProductCell
              skuId={price.skuId}
              sku={price.sku}
              title={price.title}
            />
            <td
              className={`${cell} text-right font-semibold tabular-nums text-ink`}
            >
              {money(price.unitPrice)}
            </td>
            <td
              className={`${cell} hidden text-right tabular-nums text-ink-secondary sm:table-cell`}
            >
              {money(price.retailPrice)}
            </td>
            <td
              className={`${cell} text-right tabular-nums text-ink-secondary`}
            >
              {price.percentBelowRetail === null
                ? "—"
                : `${price.percentBelowRetail.toFixed(1)}%`}
            </td>
            <td className="hidden py-2.5 text-ink-secondary md:table-cell">
              {price.terms.kind === "staff" ? (
                <Badge tone="info">Set by staff</Badge>
              ) : price.terms.kind === "retail" ? (
                <Badge tone="info">Retail</Badge>
              ) : (
                <span className="whitespace-nowrap tabular-nums">
                  <Link
                    href={`/orders/woocommerce/${price.terms.orderId}`}
                    className={linkClass}
                  >
                    #{price.orderNumber ?? "order"}
                  </Link>{" "}
                  <span className="text-muted">
                    {day(price.terms.orderedAt)}
                  </span>
                </span>
              )}
            </td>
          </tr>
        ))}
      </Table>
      <TabPager list={list} noun={["price", "prices"]} top={top} />
    </>
  );
}

function ProductsTab({ data, top }: TabProps) {
  const list = usePagedRows(data.products, { size: PAGE });
  if (data.products.length === 0)
    return <p className={quiet}>No sale orders yet.</p>;
  return (
    <>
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
        {list.rows?.map((product) => (
          <tr
            key={product.skuId ?? product.sku}
            className="border-b border-border"
          >
            <ProductCell
              skuId={product.skuId}
              sku={product.sku}
              title={product.title}
            />
            <td
              className={`${cell} hidden text-right tabular-nums text-ink-secondary sm:table-cell`}
            >
              {product.orders.toLocaleString()}
            </td>
            <td
              className={`${cell} text-right font-semibold tabular-nums text-ink`}
            >
              {product.units.toLocaleString()}
            </td>
            <td
              className={`${cell} text-right tabular-nums text-ink-secondary`}
            >
              {product.lastPrice === 0 ? "Free" : money(product.lastPrice)}
            </td>
            <td className="hidden whitespace-nowrap py-2.5 tabular-nums text-ink-secondary md:table-cell">
              {day(product.lastOrderedAt)}
            </td>
          </tr>
        ))}
      </Table>
      <TabPager list={list} noun={["product", "products"]} top={top} />
    </>
  );
}

function OrdersTab({ data, top }: TabProps) {
  const list = usePagedRows(data.orders, { size: PAGE });
  if (data.orders.length === 0)
    return <p className={quiet}>No WooCommerce orders name this client.</p>;
  return (
    <>
      <Table
        caption="Orders"
        head={[
          ["Order"],
          ["Placed by", "hidden md:table-cell"],
          ["Total", "text-right"],
          ["Status"],
        ]}
      >
        {list.rows?.map((order) => (
          <tr
            key={order._id}
            className="relative border-b border-border hover:bg-surface"
          >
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
                <span className="block truncate text-xs text-muted">
                  {order.email}
                </span>
              ) : null}
            </td>
            <td
              className={`${cell} whitespace-nowrap text-right font-medium tabular-nums text-ink`}
            >
              {money(order.total)}
            </td>
            <td className="py-2.5">
              <Badge tone={order.status.tone}>{order.status.label}</Badge>
            </td>
          </tr>
        ))}
      </Table>
      <TabPager list={list} noun={["order", "orders"]} top={top} />
    </>
  );
}

function CompanyCard({
  data,
  shipsHere,
}: {
  data: Detail;
  shipsHere: boolean;
}) {
  const company = data.company;
  const address = company?.address;
  const others = data.companyNames.filter((name) => name !== data.name);
  return (
    <Card title="Company">
      <div className="space-y-3 font-display text-sm">
        {address ? (
          <div>
            <address className="not-italic text-ink">
              <span className="block">{address.address1}</span>
              {address.address2 ? (
                <span className="block">{address.address2}</span>
              ) : null}
              <span className="block">
                {[
                  address.city,
                  [address.state, address.postcode].filter(Boolean).join(" "),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </span>
              {address.country !== "US" ? (
                <span className="block">{address.country}</span>
              ) : null}
            </address>
            {shipsHere ? (
              <p className="mt-1 text-xs text-muted">
                Orders ship to this address.
              </p>
            ) : null}
          </div>
        ) : (
          <p className="text-ink-secondary">
            No billing address on a sale order.
          </p>
        )}
        {company?.phone || company?.email ? (
          <div className="space-y-1">
            {company.phone ? (
              <a
                className={`${linkClass} block tabular-nums`}
                href={`tel:${company.phone}`}
              >
                {company.phone}
              </a>
            ) : null}
            {company.email ? (
              <a
                className={`${linkClass} block break-all`}
                href={`mailto:${company.email}`}
              >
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

type Person = {
  key: string;
  name: string;
  emails: string[];
  phones: string[];
  user: Detail["users"][number] | null;
};

function digits(text: string): string {
  return text.replace(/\D/g, "");
}

/**
 * Billing contacts on orders usually repeat a user, under the user's email or
 * name, so each one folds into the person it names and adds only the email or
 * phone that person lacks.
 */
function peopleOf(data: Detail): Person[] {
  const people: Person[] = [];
  const byEmail = new Map<string, Person>();
  const byName = new Map<string, Person>();
  for (const user of data.users) {
    const person: Person = {
      key: user._id,
      name: user.name,
      emails: user.email === user.name ? [] : [user.email],
      phones: [],
      user,
    };
    people.push(person);
    byEmail.set(folded(user.email), person);
    if (!byName.has(folded(user.name))) byName.set(folded(user.name), person);
  }
  for (const { name, email, phone } of data.contacts) {
    const known =
      (email === null ? undefined : byEmail.get(folded(email))) ??
      (name.trim() === "" ? undefined : byName.get(folded(name)));
    const person = known ?? {
      key: [name, email, phone].join("|"),
      name: name || "No name",
      emails: [],
      phones: [],
      user: null,
    };
    if (!known) {
      people.push(person);
      if (name.trim() !== "") byName.set(folded(name), person);
    }
    if (email !== null && !byEmail.has(folded(email))) {
      person.emails.push(email);
      byEmail.set(folded(email), person);
    }
    if (
      phone !== null &&
      !person.phones.some((held) => digits(held) === digits(phone))
    )
      person.phones.push(phone);
  }
  return people;
}

function PeopleCard({ people }: { people: Person[] }) {
  return (
    <Card title="People">
      {people.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">
          No storefront customer orders for this client. Staff who order for a
          client are never its users.
        </p>
      ) : (
        <>
          <ul className="space-y-3 font-display text-sm">
            {people.map(({ key, name, emails, phones, user }) => (
              <li key={key}>
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-ink">
                  {name}
                  {user?.signedIn ? (
                    <Badge tone="info">Has an account</Badge>
                  ) : null}
                </p>
                {emails.map((email) => (
                  <a
                    key={email}
                    className={`${linkClass} block break-all`}
                    href={`mailto:${email}`}
                  >
                    {email}
                  </a>
                ))}
                {phones.map((phone) => (
                  <a
                    key={phone}
                    className={`${linkClass} block tabular-nums`}
                    href={`tel:${phone}`}
                  >
                    {phone}
                  </a>
                ))}
                {user ? (
                  <p className="text-xs tabular-nums text-muted">
                    {user.ordersCount.toLocaleString()}{" "}
                    {user.ordersCount === 1 ? "sale order" : "sale orders"},{" "}
                    {money(user.totalSpent)}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
          {people.some((person) => person.user === null) ? (
            <p className="mt-3 font-display text-xs text-muted">
              People without order totals are billing names on this
              client&apos;s orders.
            </p>
          ) : null}
        </>
      )}
    </Card>
  );
}

function ShipToCard({
  locations,
  others,
}: {
  locations: Detail["shipTo"];
  others: boolean;
}) {
  return (
    <Card title={others ? "Other ship-to locations" : "Ship-to locations"}>
      <ul className="space-y-3 font-display text-sm">
        {locations.map(({ address, orders, lastUsedAt }) => (
          <li
            key={[address.address1, address.address2, address.postcode].join(
              "|",
            )}
          >
            <address className="not-italic text-ink">
              {address.company ? (
                <span className="block">{address.company}</span>
              ) : null}
              <span className="block">{address.address1}</span>
              {address.address2 ? (
                <span className="block">{address.address2}</span>
              ) : null}
              <span className="block">
                {[
                  address.city,
                  [address.state, address.postcode].filter(Boolean).join(" "),
                ]
                  .filter(Boolean)
                  .join(", ")}
              </span>
            </address>
            <p className="text-xs tabular-nums text-muted">
              {orders.toLocaleString()} {orders === 1 ? "order" : "orders"},
              last {day(lastUsedAt)}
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
      <form
        onSubmit={onPrice}
        className="flex flex-wrap items-end gap-3 px-5 pb-4"
      >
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
        <p className="px-5 pb-5 font-display text-sm text-ink-secondary">
          Loading prices…
        </p>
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
              <td className="py-2.5 text-right tabular-nums">
                {money(row.unitPrice)}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}
