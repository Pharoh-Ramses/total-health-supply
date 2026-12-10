import Link from "next/link";

import type { CheckoutView, PlannedLine } from "@/lib/checkout/plan";
import type { CheckoutTerms, TermsAvailability } from "@/lib/checkout/terms";
import { removedCopy, type RemovedCopy } from "@/lib/checkout/rx-reasons";
import { stateName } from "@/lib/members/prescription";
import { formatMoneyFromCents } from "@/lib/square/money";

const actionLink =
  "inline-flex min-h-11 items-center font-display text-sm font-semibold text-primary underline-offset-4 hover:underline";

/** Removed lines grouped by reason, so each explanation shows once with the products it covers. */
function removedGroups(
  view: CheckoutView,
): Array<{ copy: RemovedCopy; lines: PlannedLine[] }> {
  const groups = new Map<string, { copy: RemovedCopy; lines: PlannedLine[] }>();
  for (const line of view.lines) {
    if (line.removed === null) continue;
    const group = groups.get(line.removed) ?? {
      copy: removedCopy(line.removed, view.shipToState, view.approvedStates),
      lines: [],
    };
    group.lines.push(line);
    groups.set(line.removed, group);
  }
  return [...groups.values()];
}

function Explanation({
  copy,
  lines,
}: {
  copy: RemovedCopy;
  lines: PlannedLine[];
}) {
  return (
    <div className="mt-3 first:mt-0">
      <p className="font-semibold text-ink">
        {lines.map((line) => line.title).join(", ")}
        <span className="font-normal text-ink-secondary"> · {copy.label}</span>
      </p>
      <p className="mt-1 text-ink-secondary">{copy.detail}</p>
      {copy.action ? (
        <Link href={copy.action.href} className={actionLink}>
          {copy.action.text}
        </Link>
      ) : null}
    </div>
  );
}

/** Lines the buyer can't order, shown above the payment form when the rest can be ordered. */
export function RemovedNotice({
  view,
  usingTerms = false,
}: {
  view: CheckoutView;
  usingTerms?: boolean;
}) {
  const groups = removedGroups(view);
  if (groups.length === 0) return null;
  const count = groups.reduce((sum, group) => sum + group.lines.length, 0);
  return (
    <div
      role="status"
      className="rounded-lg border border-warning-ink/25 bg-warning-bg p-4 text-sm leading-6"
    >
      <p className="font-display text-base font-semibold text-ink">
        {count === 1
          ? "1 product isn't included"
          : `${count} products aren't included`}
      </p>
      <p className="mt-1 text-ink-secondary">
        {usingTerms
          ? "Place the rest on Net 30 terms now."
          : "Pay for the rest by card now."}{" "}
        {count === 1 ? "It stays" : "They stay"} in your cart, so you can order{" "}
        {count === 1 ? "it" : "them"} once you have access.
      </p>
      <div className="mt-3 border-t border-warning-ink/15 pt-3">
        {groups.map((group) => (
          <Explanation key={group.copy.label} {...group} />
        ))}
      </div>
    </div>
  );
}

/** Nothing in the cart can be ordered for this ship-to: say why and where to request access. */
export function NothingToPay({ view }: { view: CheckoutView }) {
  const groups = removedGroups(view);
  const prescription = view.lines.every((line) => line.prescription);
  return (
    <div
      role="status"
      className="rounded-lg border border-warning-ink/25 bg-warning-bg p-5 text-sm leading-6"
    >
      <p className="font-display text-base font-semibold text-ink">
        {prescription
          ? "Prescription approval needed"
          : "These products can't be ordered"}
      </p>
      <p className="mt-1 text-ink-secondary">
        {prescription
          ? `Everything in your cart is a prescription product. Your practice can order prescription products only for delivery to a state where we have verified its license${view.shipToState ? `, and ${stateName(view.shipToState)} isn't one yet` : ""}.`
          : "Nothing in your cart can be ordered for this address."}
      </p>
      <div className="mt-3 border-t border-warning-ink/15 pt-3">
        {groups.map((group) => (
          <Explanation key={group.copy.label} {...group} />
        ))}
      </div>
      <p className="mt-3 text-ink-secondary">
        Your cart is saved. Come back to checkout once you have access, or ship
        to a state where you&apos;re approved.
      </p>
    </div>
  );
}

const STEPS = [
  {
    title: "Place your order",
    body: "We save your order. Nothing is charged to a card.",
  },
  {
    title: "We email your invoice",
    body: (email: string) =>
      `It goes to ${email || "your email"} and says how to pay by bank transfer. You'll also find it under Orders in your account.`,
  },
  {
    title: "We ship when your transfer arrives",
    body: "The invoice is due on receipt. We email you when your order leaves.",
  },
] as const;

/** The invoice path in place of the card form: why, and what happens after Place order. */
export function InvoicePayment({
  view,
  email,
}: {
  view: CheckoutView;
  email: string;
}) {
  const approved =
    view.shipToState && view.approvedStates.includes(view.shipToState)
      ? stateName(view.shipToState)
      : null;
  return (
    <div className="rounded-lg border border-primary/20 bg-primary-subtle p-4 sm:p-5">
      <p className="font-display text-base font-semibold text-ink">
        Pay by invoice
      </p>
      <p className="mt-1 text-sm leading-6 text-ink-secondary">
        Your order includes prescription products, so it&apos;s paid by bank
        transfer instead of card. You don&apos;t need a card for this order.
      </p>
      <ol className="mt-4 space-y-3">
        {STEPS.map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-display text-xs font-semibold text-bg"
            >
              {index + 1}
            </span>
            <div className="text-sm leading-6">
              <p className="font-display font-semibold text-ink">
                {step.title}
              </p>
              <p className="text-ink-secondary">
                {typeof step.body === "function"
                  ? step.body(email.trim())
                  : step.body}
              </p>
            </div>
          </li>
        ))}
      </ol>
      {approved ? (
        <p className="mt-4 border-t border-primary/15 pt-3 font-display text-xs text-ink-secondary">
          Your practice is approved to order prescription products for delivery
          to {approved}.
        </p>
      ) : null}
    </div>
  );
}

/** Net 30 terms explanation and credit standing summary. */
export function TermsPayment({
  view,
  email,
  terms,
}: {
  view: CheckoutView;
  email: string;
  terms: NonNullable<CheckoutTerms>;
}) {
  const remainingAfter = Math.max(
    0,
    terms.availableCents - view.payable.subtotalCents,
  );
  const approved =
    view.method === "invoice" &&
    view.shipToState &&
    view.approvedStates.includes(view.shipToState)
      ? stateName(view.shipToState)
      : null;
  const steps = [
    {
      title: "Place your order",
      body: "We save your order and release it for shipment right away. Nothing is charged to a card.",
    },
    {
      title: "We email your invoice",
      body: `It goes to ${email.trim() || "your email"} and is due in ${terms.netDays} days by bank transfer. You'll also find it under Orders in your account.`,
    },
    {
      title: `Pay within ${terms.netDays} days`,
      body: "Use the invoice number as your bank transfer reference. Your order does not wait for the transfer before shipping.",
    },
  ];
  return (
    <div className="rounded-lg border border-primary/20 bg-primary-subtle p-4 sm:p-5">
      <p className="font-display text-base font-semibold text-ink">
        Pay on Net {terms.netDays} terms
      </p>
      <p className="mt-1 text-sm leading-6 text-ink-secondary">
        Your practice is approved for Net {terms.netDays} billing. We prepare
        this order for shipment right away and email your invoice, due in{" "}
        {terms.netDays} days.
      </p>
      <dl className="mt-4 grid gap-3 rounded-md border border-primary/15 bg-bg/70 px-4 py-3 text-sm sm:grid-cols-3">
        <div>
          <dt className="font-display text-xs text-muted">Credit limit</dt>
          <dd className="mt-0.5 font-display font-semibold tabular-nums text-ink">
            {formatMoneyFromCents(terms.limitCents)}
          </dd>
        </div>
        <div>
          <dt className="font-display text-xs text-muted">Available now</dt>
          <dd className="mt-0.5 font-display font-semibold tabular-nums text-ink">
            {formatMoneyFromCents(terms.availableCents)}
          </dd>
        </div>
        <div>
          <dt className="font-display text-xs text-muted">After this order</dt>
          <dd className="mt-0.5 font-display font-semibold tabular-nums text-ink">
            {formatMoneyFromCents(remainingAfter)}
          </dd>
        </div>
      </dl>
      <ol className="mt-4 space-y-3">
        {steps.map((step, index) => (
          <li key={step.title} className="flex gap-3">
            <span
              aria-hidden
              className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary font-display text-xs font-semibold text-bg"
            >
              {index + 1}
            </span>
            <div className="text-sm leading-6">
              <p className="font-display font-semibold text-ink">
                {step.title}
              </p>
              <p className="text-ink-secondary">{step.body}</p>
            </div>
          </li>
        ))}
      </ol>
      {approved ? (
        <p className="mt-4 border-t border-primary/15 pt-3 font-display text-xs text-ink-secondary">
          Your practice is approved to order prescription products for delivery
          to {approved}.
        </p>
      ) : null}
    </div>
  );
}

/** Calm inline notice when a client has Net 30 terms, but cannot use them on this order. */
export function TermsUnavailableNotice({
  availability,
  orderTotalCents,
  fallbackMethod,
}: {
  availability: Extract<TermsAvailability, { ok: false }>;
  orderTotalCents: number;
  fallbackMethod: "card" | "invoice";
}) {
  const terms = availability.terms;
  if (!terms || availability.reason === "none") return null;
  const fallback =
    fallbackMethod === "invoice"
      ? "You can still place this order by pay-on-receipt bank transfer below."
      : "You can still pay for this order by card below.";
  let title = `Net ${terms.netDays} isn't available for this order`;
  let detail = fallback;
  if (availability.reason === "past_due") {
    title = `Net ${terms.netDays} is paused while an invoice is past due`;
    detail =
      terms.pastDueCount > 1
        ? `You have ${terms.pastDueCount} unpaid past-due invoices. Settle them to reopen Net ${terms.netDays}. ${fallback}`
        : `You have an unpaid past-due invoice. Settle it to reopen Net ${terms.netDays}. ${fallback}`;
  } else if (availability.reason === "over_limit") {
    title = `Order exceeds remaining Net ${terms.netDays} credit`;
    detail = `This order (${formatMoneyFromCents(orderTotalCents)}) is above your remaining ${formatMoneyFromCents(terms.availableCents)} of ${formatMoneyFromCents(terms.limitCents)} limit. ${fallback}`;
  } else if (availability.reason === "paused") {
    title = `Net ${terms.netDays} terms are paused`;
    detail = `Your practice's Net ${terms.netDays} terms are currently paused. ${fallback}`;
  } else if (availability.reason === "not_approved") {
    title = `Net ${terms.netDays} requires an approved membership`;
    detail = fallback;
  }
  return (
    <div
      role="status"
      className="rounded-lg border border-warning-ink/25 bg-warning-bg p-4 text-sm leading-6"
    >
      <p className="font-display font-semibold text-ink">{title}</p>
      <p className="mt-1 text-ink-secondary">{detail}</p>
    </div>
  );
}
