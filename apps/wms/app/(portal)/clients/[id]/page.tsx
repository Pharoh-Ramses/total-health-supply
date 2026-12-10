"use client";

import { useQuery } from "convex/react";
import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { usePagedRows } from "@/components/paging";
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
  NoticeLine,
  Tabs,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { RxBadges, useToday } from "@/components/rx-review";
import { useCommand } from "@/components/use-command";
import { backTo } from "@/lib/client-list";
import { standing } from "@/lib/client-standing";
import { inviteClientUser } from "@/lib/invite-actions";
import { CreditTermsPanel } from "./credit-terms-panel";
import {
  JoinedPanel,
  PriceRequestsPanel,
  RxPanel,
  SavedPanel,
} from "./member-panels";
import { PricesTab } from "./prices-grid";
import {
  PAGE,
  ProductCell,
  TabPager,
  Table,
  cell,
  day,
  quiet,
  type Detail,
  type TabProps,
} from "./table";

type Membership = NonNullable<Detail["membership"]>;
type Address = Pick<
  Detail["shipTo"][number]["address"],
  "address1" | "postcode"
>;

function folded(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, " ");
}

function sameAddress(a: Address, b: Address): boolean {
  return (
    folded(a.address1) === folded(b.address1) &&
    folded(a.postcode) === folded(b.postcode)
  );
}

function negotiated(data: Detail): number {
  return data.prices.filter((price) => price.terms.kind !== "retail").length;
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
  const back = backTo(useSearchParams().get("from"));
  const data = useQuery(api.clients.detail, { clientId: id });
  const today = useToday();
  if (data === undefined) return <PageSkeleton label="Loading client" />;
  if (!data)
    return (
      <div className="space-y-3">
        <Empty>This client does not exist.</Empty>
        <Link href={back.href} className={linkClass}>
          {back.label === "Clients" ? "Back to clients" : back.label}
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
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <BackLink href={back.href}>{back.label}</BackLink>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight [text-wrap:balance]">
            {data.name}
          </h1>
          <div className="mt-3 flex flex-wrap items-center gap-2 font-display text-sm text-ink-secondary">
            <Badge tone={tone}>{label}</Badge>
            <RxBadges
              rx={data.rx.standing}
              today={today}
              membershipStatus={data.membership?.status ?? null}
            />
            {data.creditTerms.terms?.status === "active" ? (
              <Badge tone="info">Net {data.creditTerms.terms.netDays}</Badge>
            ) : data.creditTerms.terms?.status === "paused" ? (
              <Badge tone="caution">
                Net {data.creditTerms.terms.netDays} paused
              </Badge>
            ) : null}
            {/* On phones each fact takes its own line, so no dot starts a wrapped line. */}
            {data.membership ? (
              <span className="flex w-full items-center gap-2 tabular-nums sm:w-auto">
                <Dot />
                {joined(data.membership)}
              </span>
            ) : null}
            {stats ? (
              <span className="flex w-full items-center gap-2 tabular-nums sm:w-auto">
                <Dot />
                Ordering since {day(stats.firstOrderAt)}
              </span>
            ) : null}
          </div>
        </div>
        {data.storefront ? (
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/storefronts/${data.storefront._id}`}
              className={primaryButton}
            >
              Open storefront workspace
            </Link>
          </div>
        ) : null}
      </header>

      {stats ? (
        <dl className="grid grid-cols-2 gap-4 rounded-lg bg-surface px-5 py-4 font-display sm:grid-cols-4">
          <Stat label="Orders" value={stats.orderCount.toLocaleString()} />
          <Stat label="Spent after refunds" value={money(stats.totalSpent)} />
          <Stat label="Last order" value={day(stats.lastOrderAt)} />
          <Stat
            label="Negotiated prices"
            value={negotiated(data).toLocaleString()}
          />
        </dl>
      ) : null}

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {data.signup ? (
            <JoinedPanel data={data} signup={data.signup} />
          ) : null}
          <RxPanel data={data} />
          <CreditTermsPanel data={data} />
          {data.priceRequests.length > 0 ? (
            <PriceRequestsPanel data={data} />
          ) : null}
          {data.saved.length > 0 ? <SavedPanel data={data} /> : null}
          {data.storefront ? <WholesalePanel slug={data.slug} /> : null}
          <HistoryPanel data={data} />
        </div>
        <aside className="min-w-0 space-y-6" aria-label="Client details">
          {data.membership && (data.company || !data.signup) ? (
            <CompanyCard
              data={data}
              shipsHere={shipTo.length === 0 && data.shipTo.length > 0}
            />
          ) : null}
          {data.membership || people.length > 0 ? (
            <PeopleCard data={data} people={people} />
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
    <span className="hidden text-border-strong sm:inline" aria-hidden="true">
      ·
    </span>
  );
}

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
      "An inferred price is the latest price paid below today's retail, and stays provisional until staff set one. Check the order date, since a retail increase looks the same.",
    count: negotiated,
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
      id="client-history"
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
      <Body key={params.get("edit") ?? ""} data={data} top={top} />
    </section>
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

type LinkVia = NonNullable<Detail["users"][number]["link"]>["via"];

/** "Invited" sits with the account badge, since it gives way once the person signs up. */
const LINKED_BY: Record<
  LinkVia,
  { label: string; tone: "positive" | "neutral" } | null
> = {
  invite: null,
  request: { label: "Approved", tone: "positive" },
  staff: { label: "Linked by staff", tone: "neutral" },
  signup: { label: "Joined on the shop", tone: "neutral" },
};

function LinkBadge({ via }: { via: LinkVia }) {
  const badge = LINKED_BY[via];
  return badge ? <Badge tone={badge.tone}>{badge.label}</Badge> : null;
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

function PeopleCard({ data, people }: { data: Detail; people: Person[] }) {
  const command = useCommand();
  const [inviting, setInviting] = useState(false);
  const busy = command.busy || inviting;
  const approved = data.membership?.status === "approved";
  const clientId = data._id;

  async function onInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const email = String(new FormData(element).get("email") ?? "").trim();
    setInviting(true);
    command.setNotice(null);
    try {
      const outcome = await inviteClientUser(clientId, email);
      if (!outcome.ok) {
        command.setNotice({ tone: "error", text: outcome.message });
        return;
      }
      command.setNotice({
        tone: "ok",
        text: outcome.emailed
          ? `Invite sent to ${email}.`
          : `${email} already has an account and is now linked.`,
      });
      element.reset();
    } catch {
      command.setNotice({
        tone: "error",
        text: "The invite did not finish. Check the people list before trying again.",
      });
    } finally {
      setInviting(false);
    }
  }

  return (
    <Card title="People">
      <div className="space-y-4 font-display text-sm">
        {data.requests.length > 0 ? (
          <section
            aria-labelledby="client-requests"
            className="border-b border-border pb-4"
          >
            <h3 id="client-requests" className="font-medium text-ink">
              Requests to join
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              They signed up on the shop with an email at this client&apos;s
              domain.
            </p>
            <ul className="mt-3 space-y-3">
              {data.requests.map(({ email, name, requestedAt }) => (
                <li key={email}>
                  <p className="break-words font-medium text-ink">
                    {name ?? email}
                  </p>
                  {name ? (
                    <a
                      className={`${linkClass} block break-all`}
                      href={`mailto:${email}`}
                    >
                      {email}
                    </a>
                  ) : null}
                  <p className="text-xs tabular-nums text-muted">
                    Requested {day(requestedAt)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={primaryButton}
                      disabled={busy}
                      aria-label={`Approve ${email}`}
                      onClick={() =>
                        command.run(
                          "client.approveUser",
                          { clientId, email },
                          () =>
                            `${name ?? email} now buys at this client's prices.`,
                        )
                      }
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className={secondaryButton}
                      disabled={busy}
                      aria-label={`Decline ${email}`}
                      onClick={() =>
                        command.run(
                          "client.declineUser",
                          { clientId, email },
                          () => `Declined ${email}.`,
                        )
                      }
                    >
                      Decline
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {approved ? (
          <form onSubmit={onInvite} className="space-y-1.5">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Field label="Invite by email">
                  <input
                    name="email"
                    type="email"
                    required
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="name@company.com"
                    className={inputClass}
                  />
                </Field>
              </div>
              <button className={primaryButton} disabled={busy}>
                {inviting ? "Inviting…" : "Invite"}
              </button>
            </div>
            <p className="text-xs text-muted">
              They get an email to create a shop account and buy at this
              client&apos;s prices.
            </p>
          </form>
        ) : null}

        <NoticeLine notice={command.notice} />

        {people.length === 0 ? (
          <p className="text-ink-secondary">
            {approved
              ? "No one is linked to this client yet. Invite the people who order for it."
              : "No storefront customer orders for this client. Invites open once its membership is approved."}{" "}
            Staff who order for a client are never its users.
          </p>
        ) : (
          <ul className="space-y-3">
            {people.map(({ key, name, emails, phones, user }) => (
              <li key={key} className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-ink">
                    {user?.customerId ? (
                      <Link
                        href={`/users/${user.customerId}`}
                        className="min-w-0 break-words hover:text-primary"
                      >
                        {name}
                      </Link>
                    ) : (
                      <span className="min-w-0 break-words">{name}</span>
                    )}
                    {user?.signedIn ? (
                      <Badge tone="info">Has an account</Badge>
                    ) : user?.link?.via === "invite" ? (
                      <Badge tone="neutral">Invited</Badge>
                    ) : null}
                    {user?.link ? <LinkBadge via={user.link.via} /> : null}
                  </p>
                  {emails.map((email) => (
                    <a
                      key={email}
                      className={`${linkClass} block [overflow-wrap:anywhere]`}
                      href={`mailto:${email}`}
                    >
                      {email.slice(0, email.lastIndexOf("@"))}
                      <wbr />
                      {email.slice(email.lastIndexOf("@"))}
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
                  {user ? <UserTotals user={user} /> : null}
                </div>
                {user ? (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Remove ${user.email} from this client`}
                    className="-mr-2 -mt-1 h-8 shrink-0 rounded-md px-2 text-xs font-medium text-muted hover:bg-surface hover:text-danger disabled:opacity-60"
                    onClick={() =>
                      command.run(
                        "client.removeUser",
                        { clientId, email: user.email },
                        () => `Removed ${user.email} from this client.`,
                      )
                    }
                  >
                    Remove
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {people.some((person) => person.user === null) ? (
          <p className="text-xs text-muted">
            People without order totals are billing names on this client&apos;s
            orders.
          </p>
        ) : null}
      </div>
    </Card>
  );
}

function UserTotals({ user }: { user: Detail["users"][number] }) {
  if (user.link && user.ordersCount === 0)
    return (
      <p className="text-xs tabular-nums text-muted">
        Linked {day(user.link.at)}, no orders yet
      </p>
    );
  return (
    <p className="text-xs tabular-nums text-muted">
      {user.ordersCount.toLocaleString()}{" "}
      {user.ordersCount === 1 ? "sale order" : "sale orders"},{" "}
      {money(user.totalSpent)}
    </p>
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
