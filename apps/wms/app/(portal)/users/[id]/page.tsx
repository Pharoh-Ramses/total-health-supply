"use client";

import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState, type FormEvent } from "react";
import { api } from "@ths/backend/api";
import type { Id } from "@ths/backend/dataModel";
import { Pager, usePagedRows } from "@/components/paging";
import { BackLink, Card, PageSkeleton, Stat } from "@/components/panels";
import {
  Badge,
  Empty,
  NoticeLine,
  inputClass,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
  type Notice,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { deleteShopUser } from "@/lib/user-actions";

type Detail = NonNullable<FunctionReturnType<typeof api.users.detail>>;
type Membership = Detail["clients"][number];

const PAGE = 50;

const dangerButton =
  "inline-flex h-10 items-center rounded-md bg-danger px-4 font-display text-sm font-medium text-bg hover:opacity-90 disabled:opacity-60";

function day(at: number): string {
  return new Date(at).toLocaleDateString("en-US", { dateStyle: "medium" });
}

function howLinked(member: Membership): string {
  switch (member.via) {
    case "invite":
      return `Invited ${day(member.at)}`;
    case "request":
      return `Request approved ${day(member.at)}`;
    case "staff":
      return `Linked by staff ${day(member.at)}`;
    case "signup":
      return `Joined on the shop ${day(member.at)}`;
    case "order_history":
      return "From order history";
  }
}

export default function UserDetail() {
  const { id } = useParams<{ id: Id<"storefrontCustomers"> }>();
  const data = useQuery(api.users.detail, { customerId: id });
  const [deleted, setDeleted] = useState<{
    name: string;
    warning: string | null;
  } | null>(null);

  if (deleted)
    return (
      <div className="space-y-3 font-display text-sm">
        <p role="status" className="text-ink">
          {deleted.name} is deleted.
        </p>
        {deleted.warning ? (
          <p role="alert" className="font-medium text-ink">
            {deleted.warning}
          </p>
        ) : null}
        <Link href="/users" className={linkClass}>
          Back to users
        </Link>
      </div>
    );
  if (data === undefined) return <PageSkeleton label="Loading person" />;
  if (!data)
    return (
      <div className="space-y-3">
        <Empty>This person is not a THS customer.</Empty>
        <Link href="/users" className={linkClass}>
          Back to users
        </Link>
      </div>
    );

  const lastOrder = data.orders[0]?.createdAt ?? null;
  return (
    <div className="space-y-6">
      <header>
        <BackLink href="/users">Users</BackLink>
        <h1 className="mt-2 break-words font-display text-3xl font-semibold tracking-tight [text-wrap:balance]">
          {data.name}
        </h1>
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 font-display text-sm text-ink-secondary">
          {data.staff ? <Badge tone="neutral">Staff</Badge> : null}
          {data.signedIn ? (
            <Badge tone="info">Signed in to the shop</Badge>
          ) : (
            <Badge tone="neutral">No shop sign-in</Badge>
          )}
          {data.name !== data.email ? (
            <a className={`${linkClass} break-all`} href={`mailto:${data.email}`}>
              {data.email}
            </a>
          ) : null}
          {data.phone ? (
            <a className={`${linkClass} tabular-nums`} href={`tel:${data.phone}`}>
              {data.phone}
            </a>
          ) : null}
          {data.company ? <span>{data.company}</span> : null}
          {data.wooCommerceId !== null ? (
            <span className="tabular-nums text-muted">
              WooCommerce customer #{data.wooCommerceId}
            </span>
          ) : null}
        </div>
      </header>

      <dl className="grid grid-cols-2 gap-4 rounded-lg bg-surface px-5 py-4 font-display sm:grid-cols-4">
        <Stat label="Sale orders" value={data.ordersCount.toLocaleString()} />
        <Stat label="Spent after refunds" value={money(data.totalSpent)} />
        <Stat label="Last order" value={lastOrder ? day(lastOrder) : "—"} />
        <Stat label="Clients" value={data.clients.length.toLocaleString()} />
      </dl>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <OrdersCard data={data} />
        </div>
        <div className="space-y-6">
          <ClientsCard data={data} />
          <DeleteCard
            data={data}
            onDeleted={(warning) => setDeleted({ name: data.name, warning })}
          />
        </div>
      </div>
    </div>
  );
}

function OrdersCard({ data }: { data: Detail }) {
  const list = usePagedRows(data.orders, { size: PAGE });
  const top = useRef<HTMLDivElement>(null);
  return (
    <Card title="Orders">
      {data.orders.length === 0 ? (
        <p className="font-display text-sm text-ink-secondary">
          No orders yet.
        </p>
      ) : (
        <div className="space-y-4">
          <div ref={top} className="overflow-x-auto">
            <table className="w-full text-left font-display text-sm">
              <caption className="sr-only">Orders</caption>
              <thead className="border-b border-border text-xs text-muted">
                <tr>
                  <th scope="col" className="py-2.5 pr-4 font-medium">
                    Order
                  </th>
                  <th
                    scope="col"
                    className="hidden py-2.5 pr-4 font-medium md:table-cell"
                  >
                    Client
                  </th>
                  <th
                    scope="col"
                    className="hidden py-2.5 pr-4 text-right font-medium sm:table-cell"
                  >
                    Units
                  </th>
                  <th
                    scope="col"
                    className="py-2.5 pr-4 text-right font-medium"
                  >
                    Total
                  </th>
                  <th scope="col" className="py-2.5 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody>
                {list.rows?.map((order) => (
                  <tr
                    key={order._id}
                    className="relative border-b border-border hover:bg-surface"
                  >
                    <td className="py-2.5 pr-4">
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
                    <td className="hidden max-w-56 truncate py-2.5 pr-4 text-ink-secondary md:table-cell">
                      {order.client?.name ?? "—"}
                    </td>
                    <td className="hidden py-2.5 pr-4 text-right tabular-nums text-ink-secondary sm:table-cell">
                      {order.units.toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-4 text-right font-medium tabular-nums text-ink">
                      {money(order.total)}
                    </td>
                    <td className="py-2.5">
                      <Badge tone={order.status.tone}>
                        {order.status.label}
                      </Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pager list={list} noun={["order", "orders"]} top={top} />
        </div>
      )}
    </Card>
  );
}

function ClientsCard({ data }: { data: Detail }) {
  const command = useCommand();
  const customerId = data._id;
  const busy = command.busy;

  function onAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const clientId = String(new FormData(element).get("clientId") ?? "");
    const client = data.linkable.find((row) => row._id === clientId);
    if (!client) return;
    void command
      .run("user.linkClient", { customerId, clientId: client._id }, () =>
        `${data.name} now orders for ${client.name}.`,
      )
      .then((outcome) => {
        if (outcome.ok) element.reset();
      });
  }

  return (
    <Card title="Clients">
      <div className="space-y-4 font-display text-sm">
        {data.clients.length === 0 ? (
          <p className="text-ink-secondary">
            {data.staff
              ? "Staff are never client users."
              : "Not a user of any client. They buy at THS retail prices."}
          </p>
        ) : (
          <ul className="space-y-3">
            {data.clients.map((member) => (
              <li
                key={member.clientId}
                className="flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <Link
                    href={`/clients/${member.clientId}`}
                    className="break-words font-medium text-ink hover:text-primary"
                  >
                    {member.name}
                  </Link>
                  <p className="text-xs tabular-nums text-muted">
                    {howLinked(member)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  aria-label={`Remove ${data.name} from ${member.name}`}
                  className="-mr-2 -mt-1 h-8 shrink-0 rounded-md px-2 text-xs font-medium text-muted hover:bg-surface hover:text-danger disabled:opacity-60"
                  onClick={() =>
                    command.run(
                      "user.unlinkClient",
                      { customerId, clientId: member.clientId },
                      () => `Removed ${data.name} from ${member.name}.`,
                    )
                  }
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        )}
        {data.clients.length > 1 ? (
          <p className="text-xs text-muted">
            Until the shop asks which client they order for, it prices them at{" "}
            {data.clients[0].name}.
          </p>
        ) : null}

        {data.requests.length > 0 ? (
          <section
            aria-labelledby="user-requests"
            className="border-t border-border pt-4"
          >
            <h3 id="user-requests" className="font-medium text-ink">
              Requests to join
            </h3>
            <ul className="mt-3 space-y-3">
              {data.requests.map((request) => (
                <li key={request._id}>
                  <p className="font-medium text-ink">{request.name}</p>
                  <p className="text-xs tabular-nums text-muted">
                    Requested {day(request.requestedAt)}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      className={primaryButton}
                      disabled={busy}
                      aria-label={`Approve ${data.name} for ${request.name}`}
                      onClick={() =>
                        command.run(
                          "client.approveUser",
                          { clientId: request._id, email: data.email },
                          () => `${data.name} now orders for ${request.name}.`,
                        )
                      }
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      className={secondaryButton}
                      disabled={busy}
                      aria-label={`Decline ${data.name} for ${request.name}`}
                      onClick={() =>
                        command.run(
                          "client.declineUser",
                          { clientId: request._id, email: data.email },
                          () => `Declined the request to join ${request.name}.`,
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

        {data.orderedFor.length > 0 ? (
          <section
            aria-labelledby="user-ordered-for"
            className="border-t border-border pt-4"
          >
            <h3 id="user-ordered-for" className="font-medium text-ink">
              Ordered for
            </h3>
            <p className="mt-0.5 text-xs text-muted">
              Their orders name these clients, but they are not a user of them.
            </p>
            <ul className="mt-3 space-y-2">
              {data.orderedFor.map((client) => (
                <li
                  key={client._id}
                  className="flex items-center justify-between gap-3"
                >
                  <Link
                    href={`/clients/${client._id}`}
                    className="min-w-0 break-words text-ink hover:text-primary"
                  >
                    {client.name}
                  </Link>
                  <button
                    type="button"
                    className={`${secondaryButton} h-8 shrink-0 px-3`}
                    disabled={busy}
                    aria-label={`Link ${data.name} to ${client.name}`}
                    onClick={() =>
                      command.run(
                        "user.linkClient",
                        { customerId, clientId: client._id },
                        () => `${data.name} now orders for ${client.name}.`,
                      )
                    }
                  >
                    Link
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {data.linkable.length > 0 ? (
          <form
            onSubmit={onAdd}
            className="space-y-1.5 border-t border-border pt-4"
          >
            <label htmlFor="user-add-client" className="block text-ink-secondary">
              Add to a client
            </label>
            <div className="flex items-center gap-2">
              <select
                id="user-add-client"
                name="clientId"
                required
                defaultValue=""
                className={`${inputClass} min-w-0 flex-1`}
              >
                <option value="" disabled>
                  Choose a client
                </option>
                {data.linkable.map((client) => (
                  <option key={client._id} value={client._id}>
                    {client.name}
                  </option>
                ))}
              </select>
              <button className={primaryButton} disabled={busy}>
                Link
              </button>
            </div>
            <p className="text-xs text-muted">
              Clients with an approved membership. No email is sent.
            </p>
          </form>
        ) : null}

        <NoticeLine notice={command.notice} />
      </div>
    </Card>
  );
}

function DeleteCard({
  data,
  onDeleted,
}: {
  data: Detail;
  onDeleted: (warning: string | null) => void;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const orders = data.orders.length;
  const blocked = data.staff
    ? "Staff accounts cannot be deleted here."
    : orders > 0
      ? `${data.name} has ${orders.toLocaleString()} ${orders === 1 ? "order" : "orders"}, so they stay on record.`
      : null;

  async function onDelete() {
    setBusy(true);
    setNotice(null);
    try {
      const outcome = await deleteShopUser(data._id, data.clerkUserId);
      if (!outcome.ok) {
        setNotice({ tone: "error", text: outcome.message });
        return;
      }
      dialog.current?.close();
      onDeleted(outcome.warning);
      if (outcome.warning === null) router.push("/users");
    } catch {
      setNotice({
        tone: "error",
        text: "The delete did not finish. Reload the page to see whether the person is still here.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Delete person">
      <div className="space-y-3 font-display text-sm">
        <p className="text-ink-secondary">
          {blocked ??
            `Removes ${data.name}'s customer record, their client links and requests${data.signedIn ? ", and their shop sign-in" : ""}. This cannot be undone.`}
        </p>
        <button
          type="button"
          className={dangerButton}
          disabled={blocked !== null}
          onClick={() => {
            setNotice(null);
            dialog.current?.showModal();
          }}
        >
          Delete…
        </button>
      </div>
      <dialog
        ref={dialog}
        aria-labelledby="delete-user-title"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border border-border bg-bg p-5 text-ink backdrop:bg-black/40"
      >
        <h2
          id="delete-user-title"
          className="font-display text-lg font-semibold [text-wrap:balance]"
        >
          Delete {data.name}?
        </h2>
        <p className="mt-2 font-display text-sm text-ink-secondary">
          {data.email} loses their customer record and every client link
          {data.signedIn ? ", and can no longer sign in to the shop" : ""}.
          This cannot be undone.
        </p>
        <div className="mt-3">
          <NoticeLine notice={notice} />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            className={secondaryButton}
            disabled={busy}
            onClick={() => dialog.current?.close()}
          >
            Cancel
          </button>
          <button
            type="button"
            className={dangerButton}
            disabled={busy}
            onClick={onDelete}
          >
            {busy ? "Deleting…" : "Delete"}
          </button>
        </div>
      </dialog>
    </Card>
  );
}
