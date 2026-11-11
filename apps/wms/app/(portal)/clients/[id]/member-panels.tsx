"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRef, type ReactNode } from "react";
import { usePagedRows } from "@/components/paging";
import { Panel } from "@/components/panels";
import {
  Badge,
  NoticeLine,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { standing } from "@/lib/client-standing";
import {
  PAGE,
  PRICE_REQUEST_EDIT,
  ProductCell,
  TabPager,
  Table,
  cell,
  day,
  type Detail,
} from "./table";

type Signup = NonNullable<Detail["signup"]>;
type Request = Detail["priceRequests"][number];

const REFERRAL: Record<Signup["referral"]["source"], string> = {
  search: "Search engine",
  social: "Social media",
  colleague: "A colleague",
  salesperson: "A THS salesperson",
  event: "An event",
  other: "Other",
};

function Term({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 break-words text-ink">{children}</dd>
    </div>
  );
}

export function JoinedPanel({
  data,
  signup,
}: {
  data: Detail;
  signup: Signup;
}) {
  const { address, referral } = signup;
  const duplicate = data.possibleDuplicateOf;
  return (
    <Panel
      title="Joined on the shop"
      description={`What the practice told us when it joined on ${day(signup.at)}.`}
    >
      {duplicate ? (
        <p
          role="note"
          className="mx-5 mb-4 rounded-md bg-warning-bg px-3 py-2 font-display text-sm text-warning-ink"
        >
          May be the same business as{" "}
          <Link
            href={`/clients/${duplicate._id}`}
            className="font-medium underline underline-offset-2"
          >
            {duplicate.name}
          </Link>
          . Joining never attaches a person to an existing client.
          {data.membership?.status === "pending"
            ? " Check before approving."
            : null}
        </p>
      ) : null}
      <dl className="grid gap-x-6 gap-y-4 px-5 pb-5 font-display text-sm sm:grid-cols-2">
        <Term label="License">
          <span className="tabular-nums">{signup.licenseNumber}</span>
          <span className="text-ink-secondary"> · {signup.licenseState}</span>
        </Term>
        <Term label="Phone">
          <a
            className={`${linkClass} tabular-nums`}
            href={`tel:${signup.phone}`}
          >
            {signup.phone}
          </a>
        </Term>
        <Term label="Email">
          <a
            className={`${linkClass} break-all`}
            href={`mailto:${signup.email}`}
          >
            {signup.email}
          </a>
        </Term>
        <Term label="Address">
          <address className="not-italic">
            <span className="block">{address.address1}</span>
            {address.address2 ? (
              <span className="block">{address.address2}</span>
            ) : null}
            <span className="block">
              {address.city}, {address.state} {address.postcode}
            </span>
            {address.country !== "US" ? (
              <span className="block">{address.country}</span>
            ) : null}
          </address>
        </Term>
        <Term label="Heard about THS from">
          {REFERRAL[referral.source]}
          {referral.detail ? (
            <span className="block text-ink-secondary">{referral.detail}</span>
          ) : null}
        </Term>
        <Term label="Salesperson they talked to">
          {signup.salesperson?.name ?? (
            <span className="text-ink-secondary">None named</span>
          )}
        </Term>
      </dl>
      <MembershipBar data={data} />
    </Panel>
  );
}

function MembershipBar({ data }: { data: Detail }) {
  const command = useCommand();
  const { label, tone } = standing(data);
  const status = data.membership?.status;
  const pending = status === "pending";
  const clientId = data._id;
  return (
    <div className="space-y-2 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap items-center gap-2 text-ink-secondary">
          <span>Membership</span>
          <Badge tone={tone}>{label}</Badge>
        </p>
        {pending || status === "declined" ? (
          <div className="flex flex-wrap gap-2">
            {pending ? (
              <button
                type="button"
                className={secondaryButton}
                disabled={command.busy}
                onClick={() =>
                  command.run(
                    "client.decideMembership",
                    { clientId, decision: "decline" },
                    () => `Declined ${data.name}.`,
                  )
                }
              >
                Decline
              </button>
            ) : null}
            <button
              type="button"
              className={primaryButton}
              disabled={command.busy}
              onClick={() =>
                command.run(
                  "client.decideMembership",
                  { clientId, decision: "approve" },
                  () => `${data.name} is now a member.`,
                )
              }
            >
              Approve membership
            </button>
          </div>
        ) : null}
      </div>
      {pending ? (
        <p className="text-xs text-muted">
          Invites and requests to join open once the membership is approved.
        </p>
      ) : null}
      <NoticeLine notice={command.notice} />
    </div>
  );
}

function PriceCell({ price }: { price: number | null }) {
  return (
    <td className="py-2.5 text-right tabular-nums">
      {price === null ? (
        <span className="text-muted">Not set</span>
      ) : (
        <span className="font-semibold text-ink">{money(price)}</span>
      )}
    </td>
  );
}

export function PriceRequestsPanel({ data }: { data: Detail }) {
  const open = data.priceRequests.find(
    (request) => request.status.kind === "open",
  );
  const closed = data.priceRequests.flatMap((request) =>
    request.status.kind === "closed"
      ? [{ ...request, pricedAt: request.status.at }]
      : [],
  );
  return (
    <Panel
      title="Price requests"
      description="Products the client asked to have priced. Set each price in Negotiated prices, then mark the request priced."
    >
      {open ? (
        <OpenRequest data={data} request={open} />
      ) : (
        <p className="px-5 pb-4 font-display text-sm text-ink-secondary">
          No open price request.
        </p>
      )}
      {closed.length > 0 ? (
        <div className="border-t border-border px-5 py-4 font-display text-sm">
          <h3 className="text-xs text-muted">Earlier requests</h3>
          <ul className="mt-2 space-y-1 tabular-nums text-ink-secondary">
            {closed.map((request) => (
              <li key={request._id}>
                Priced {day(request.pricedAt)} · {request.products.length}{" "}
                {request.products.length === 1 ? "product" : "products"}, asked{" "}
                {day(request.requestedAt)} by {request.requestedBy}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </Panel>
  );
}

function OpenRequest({ data, request }: { data: Detail; request: Request }) {
  const pathname = usePathname();
  const command = useCommand();
  const priced = request.products.filter(
    (product) => product.negotiatedPrice !== null,
  ).length;
  const total = request.products.length;
  return (
    <>
      <p className="px-5 pb-3 font-display text-sm tabular-nums text-ink-secondary">
        <Badge tone="caution">Open</Badge> Asked {day(request.requestedAt)} by{" "}
        {request.requestedBy}. {priced} of {total}{" "}
        {total === 1 ? "product has" : "products have"} a negotiated price.
      </p>
      <Table
        caption="Products in the open price request"
        head={[["Product"], ["Negotiated price", "text-right last:pr-0"]]}
      >
        {request.products.map((product) => (
          <tr key={product.skuId} className="border-b border-border">
            <ProductCell
              skuId={product.skuId}
              sku={product.sku}
              title={product.title}
            />
            <PriceCell price={product.negotiatedPrice} />
          </tr>
        ))}
      </Table>
      <div className="flex flex-wrap items-center justify-end gap-2 px-5 pb-4 pt-2">
        <div className="mr-auto min-w-0">
          <NoticeLine notice={command.notice} />
        </div>
        <Link
          href={`${pathname}?tab=prices&edit=${PRICE_REQUEST_EDIT}#client-history`}
          className={secondaryButton}
        >
          Set prices
        </Link>
        <button
          type="button"
          className={primaryButton}
          disabled={command.busy}
          onClick={() =>
            command.run(
              "client.closePriceRequest",
              { requestId: request._id },
              () => `Marked ${data.name}'s price request priced.`,
            )
          }
        >
          Mark priced
        </button>
      </div>
    </>
  );
}

export function SavedPanel({ data }: { data: Detail }) {
  const top = useRef<HTMLDivElement>(null);
  const list = usePagedRows(data.saved, { size: PAGE, key: "saved" });
  return (
    <div ref={top} className="scroll-mt-4">
      <Panel
        title="Saved products"
        description="Products the client's people saved as ones they expect to buy."
      >
        <Table
          caption="Saved products"
          head={[
            ["Product"],
            ["Saved", "hidden md:table-cell"],
            ["Negotiated price", "text-right last:pr-0"],
          ]}
        >
          {list.rows?.map((product) => (
            <tr key={product.skuId} className="border-b border-border">
              <ProductCell
                skuId={product.skuId}
                sku={product.sku}
                title={product.title}
              />
              <td
                className={`${cell} hidden tabular-nums text-ink-secondary md:table-cell`}
              >
                {day(product.savedAt)}
                <span className="block truncate text-xs text-muted">
                  {product.savedBy}
                </span>
              </td>
              <PriceCell price={product.negotiatedPrice} />
            </tr>
          ))}
        </Table>
        <TabPager list={list} noun={["product", "products"]} top={top} />
      </Panel>
    </div>
  );
}
