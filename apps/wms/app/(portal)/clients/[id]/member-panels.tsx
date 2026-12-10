"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import type { LicenseChoice } from "@ths/backend/licenses";
import {
  DeclineMembershipDialog,
  MergeDuplicateDialog,
  REFERRAL_LABELS,
  declinedText,
  formatPhone,
} from "@/components/membership-dialogs";
import { usePagedRows } from "@/components/paging";
import { CardNotice, Panel } from "@/components/panels";
import {
  AddLicense,
  RxBadges,
  RxReview,
  useToday,
} from "@/components/rx-review";
import { useStaffName } from "@/components/staff-directory";
import {
  Badge,
  NoticeLine,
  linkClass,
  money,
  primaryButton,
  secondaryButton,
  type Notice,
} from "@/components/ui";
import { useCommand } from "@/components/use-command";
import { standing } from "@/lib/client-standing";
import {
  approvedMembershipText,
  byState,
  isMembershipClosure,
  listed,
  rxSentence,
} from "@/lib/rx-approval";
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
  const router = useRouter();
  const mergeCommand = useCommand();
  const mergeTrigger = useRef<HTMLButtonElement>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const { address, referral } = signup;
  const duplicate = data.possibleDuplicateOf;
  const canLink = Boolean(
    duplicate?.canMerge && data.membership?.status !== "approved",
  );

  async function onMerge(
    licenseChoices: LicenseChoice[],
  ): Promise<{ ok: boolean; code?: string }> {
    if (!duplicate) return { ok: false };
    const outcome = await mergeCommand.run(
      "client.mergeIntoExisting",
      {
        pendingClientId: data._id,
        targetClientId: duplicate._id,
        licenseChoices,
      },
      (result) => ({
        text: result.deletedPending
          ? `Linked ${data.name} to ${duplicate.name}.`
          : `Linked ${data.name} to ${duplicate.name}. This record stayed because it has order or storefront history.`,
        link: {
          href: `/clients/${duplicate._id}#rx-approval`,
          label: `View ${duplicate.name}'s Rx approval`,
        },
      }),
    );
    if (outcome.ok && outcome.result.deletedPending) {
      router.push(`/clients/${duplicate._id}#rx-approval`);
    }
    return outcome.ok ? { ok: true } : { ok: false, code: outcome.code };
  }

  return (
    <Panel
      title="Joined on the shop"
      description={`What the practice told us when it joined on ${day(signup.at)}.`}
    >
      {duplicate ? (
        <div
          role="note"
          className="mx-5 mb-4 space-y-2 rounded-md bg-warning-bg px-3 py-2 font-display text-sm text-warning-ink"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="min-w-0">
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
            {canLink ? (
              <button
                ref={mergeTrigger}
                type="button"
                className="inline-flex h-11 shrink-0 items-center rounded-md border border-warning-ink/30 bg-bg px-3 font-display text-xs font-medium text-ink hover:bg-surface disabled:opacity-60 sm:h-8"
                disabled={mergeCommand.busy}
                onClick={() => {
                  mergeCommand.setNotice(null);
                  setMergeOpen(true);
                }}
              >
                Link to existing…
              </button>
            ) : null}
          </div>
          <NoticeLine notice={mergeCommand.notice} />
        </div>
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
            {formatPhone(signup.phone)}
          </a>
        </Term>
        <Term label="Email">
          <a
            className={`${linkClass} [overflow-wrap:anywhere]`}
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
          {REFERRAL_LABELS[referral.source]}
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
      {canLink && duplicate && mergeOpen ? (
        <MergeDuplicateDialog
          pendingClientId={data._id}
          targetClientId={duplicate._id}
          pendingName={data.name}
          targetName={duplicate.name}
          busy={mergeCommand.busy}
          notice={mergeCommand.notice}
          onClearNotice={() => mergeCommand.setNotice(null)}
          onConfirm={onMerge}
          onClose={() => {
            setMergeOpen(false);
            mergeTrigger.current?.focus();
          }}
        />
      ) : null}
    </Panel>
  );
}

function MembershipBar({ data }: { data: Detail }) {
  const command = useCommand();
  const declineDialog = useRef<HTMLDialogElement>(null);
  const { label, tone } = standing(data);
  const membership = data.membership;
  const status = membership?.status;
  const pending = status === "pending";
  const approved = status === "approved";
  const clientId = data._id;
  const openRx = [
    ...new Set([...data.rx.standing.requested, ...data.rx.standing.renewing]),
  ].sort();
  const held = byState(data.rx.licenses)
    .filter((license) => isMembershipClosure(license.review))
    .map((license) => license.state);

  async function onDecline(reason: string | undefined): Promise<boolean> {
    const outcome = await command.run(
      "client.decideMembership",
      { clientId, decision: "decline", ...(reason ? { reason } : {}) },
      ({ rxClosed }) =>
        declinedText(data.name, rxClosed, approved ? "revoke" : "decline"),
    );
    return outcome.ok;
  }

  return (
    <div className="space-y-2 rounded-b-lg border-t border-border bg-surface px-5 py-3 font-display text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex flex-wrap items-center gap-2 text-ink-secondary">
          <span>Membership</span>
          <Badge tone={tone}>{label}</Badge>
        </p>
        {pending || status === "declined" ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={primaryButton}
              disabled={command.busy}
              onClick={() =>
                command.run(
                  "client.decideMembership",
                  { clientId, decision: "approve" },
                  ({ rxReopened }) =>
                    rxReopened.length > 0
                      ? {
                          text: approvedMembershipText(data.name, rxReopened),
                          link: {
                            href: `#rx-${rxReopened[0]}`,
                            label:
                              rxReopened.length === 1
                                ? "Review it below"
                                : "Review them below",
                            onClick: (event) => {
                              const row = document.getElementById(
                                `rx-${rxReopened[0]}`,
                              );
                              if (!row) return;
                              event.preventDefault();
                              row.scrollIntoView({
                                behavior: "smooth",
                                block: "start",
                              });
                              row.focus({ preventScroll: true });
                              window.history.replaceState(
                                null,
                                "",
                                `#rx-${rxReopened[0]}`,
                              );
                            },
                          },
                        }
                      : approvedMembershipText(data.name, rxReopened),
                )
              }
            >
              Approve membership
            </button>
            {pending ? (
              <button
                type="button"
                className={secondaryButton}
                disabled={command.busy}
                onClick={() => {
                  command.setNotice(null);
                  declineDialog.current?.showModal();
                }}
              >
                Decline membership…
              </button>
            ) : null}
          </div>
        ) : approved ? (
          <button
            type="button"
            className="inline-flex h-11 items-center rounded-md border border-border bg-bg px-3 font-display text-xs font-medium text-ink-secondary hover:bg-surface-raised hover:text-danger disabled:opacity-60 sm:h-9"
            disabled={command.busy}
            onClick={() => {
              command.setNotice(null);
              declineDialog.current?.showModal();
            }}
          >
            Revoke membership…
          </button>
        ) : null}
      </div>
      {membership?.status === "declined" && membership.reason ? (
        <p className="text-ink-secondary">
          Decline reason: {membership.reason}
        </p>
      ) : null}
      {membership?.status === "approved" && membership.note ? (
        <p className="text-ink-secondary">Approval note: {membership.note}</p>
      ) : null}
      {pending ? (
        <p className="text-xs text-muted">
          Invites and requests to join open once the membership is approved.
        </p>
      ) : null}
      {status === "declined" && held.length > 0 ? (
        <p className="text-xs text-muted">
          Approving also reopens the {listed(held)} prescription access{" "}
          {held.length === 1 ? "request" : "requests"}.
        </p>
      ) : null}
      <NoticeLine notice={command.notice} />
      {pending || approved ? (
        <DeclineMembershipDialog
          dialogRef={declineDialog}
          clientName={data.name}
          mode={approved ? "revoke" : "decline"}
          closes={openRx}
          busy={command.busy}
          notice={command.notice}
          onConfirm={onDecline}
        />
      ) : null}
    </div>
  );
}

/**
 * A row from an Rx worklist links here with `#rx-approval`. The page renders
 * after its data loads, so the panel scrolls itself into view and takes focus
 * once, instead of relying on the browser's hash jump.
 */
function useArrival(target: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const hash = window.location.hash;
    if (hash === "#rx-approval" || hash === "#rx") {
      target.current?.scrollIntoView({ block: "start" });
      target.current?.focus({ preventScroll: true });
      return;
    }
    if (hash.startsWith("#rx-")) {
      const row = document.getElementById(hash.slice(1));
      row?.scrollIntoView({ block: "start" });
      row?.focus({ preventScroll: true });
    }
  }, [target]);
}

/**
 * Rx approval: the standing in one sentence, each state's license with its
 * actions, and Add license. A License needed client opens on the form.
 */
export function RxPanel({ data }: { data: Detail }) {
  const today = useToday();
  const nameOf = useStaffName();
  // The latest finished action, so an older one never sits beside a changed license.
  const [notice, setNotice] = useState<Notice>(null);
  const [ownRevisions, setOwnRevisions] = useState<Record<string, number>>({});
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useArrival(heading);
  // A finished action takes focus to its result, since the form that held focus is gone.
  useEffect(() => {
    if (notice) noticeRef.current?.focus();
  }, [notice]);
  const onResolved = (
    text: string,
    saved?: { state: string; revision: number | null },
  ) => {
    if (saved?.revision != null) {
      const { state, revision } = saved;
      setOwnRevisions((prev) => ({ ...prev, [state]: revision }));
    }
    setNotice({ tone: "ok", text });
  };
  const rx = data.rx.standing;
  const licenses = byState(data.rx.licenses);
  const membershipStatus = data.membership?.status ?? null;
  const claim = data.signup
    ? { state: data.signup.licenseState, number: data.signup.licenseNumber }
    : null;
  const initial =
    claim && !licenses.some((license) => license.state === claim.state)
      ? claim
      : { state: data.company?.address?.state ?? "", number: "" };
  return (
    <section
      id="rx"
      aria-labelledby="rx-approval"
      className="rounded-lg border border-border bg-bg"
    >
      <div className="px-5 pb-4 pt-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2
            id="rx-approval"
            ref={heading}
            tabIndex={-1}
            className="-mx-1 scroll-mt-20 rounded-sm px-1 font-display text-lg font-semibold lg:scroll-mt-6"
          >
            Rx approval
          </h2>
          <RxBadges
            rx={rx}
            today={today}
            membershipStatus={membershipStatus}
          />
        </div>
        <p className="mt-1 max-w-[65ch] font-display text-sm text-ink-secondary">
          {rxSentence(rx, licenses, nameOf, today, membershipStatus)}
        </p>
        <CardNotice notice={notice} ref={noticeRef} />
      </div>
      {licenses.length > 0 ? (
        <ul className="divide-y divide-border border-t border-border">
          {licenses.map((license) => (
            <li
              key={license.state}
              id={`rx-${license.state}`}
              tabIndex={-1}
              className="scroll-mt-20 px-5 py-4 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary/50 lg:scroll-mt-6"
            >
              <RxReview
                clientId={data._id}
                clientName={data.name}
                license={license}
                membershipStatus={membershipStatus}
                ownRevision={ownRevisions[license.state] ?? null}
                onResolved={onResolved}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <AddLicense
        clientId={data._id}
        clientName={data.name}
        licenses={licenses}
        initial={initial}
        defaultOpen={rx.todo === "add_license"}
        membershipStatus={membershipStatus}
        onResolved={onResolved}
      />
    </section>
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
      description="Set a negotiated price for each requested product, then mark the request priced."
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
          disabled={command.busy || priced < total}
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
