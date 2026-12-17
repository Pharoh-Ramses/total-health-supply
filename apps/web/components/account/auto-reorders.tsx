"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { api } from "@ths/backend/api";

import { cancelAutoReorder, pauseAutoReorder, quoteAutoReorder, resumeAutoReorder } from "@/app/actions/recurring";
import { AutoReorderForm } from "@/components/account/auto-reorders-form";
import { autoReorderCadences, autoReorderDate, autoReorderMoney, unavailableIntro } from "@/components/account/auto-reorders-format";
import { Button } from "@/components/ui/button";
import { ZoneLink } from "@/components/zone-link";
import type { AccountCatalog } from "@/lib/commerce/account";
import type { SavedCard } from "@/lib/square/cards";

type Data = FunctionReturnType<typeof api.recurring.list>;
type Plan = Data["plans"][number];
type Quote = FunctionReturnType<typeof api.recurring.quote>;
type Address = FunctionArgs<typeof api.recurring.quote>["shipping"];

export type AutoReordersProps = {
  data: Data;
  catalog: AccountCatalog;
  approved: boolean;
  cards: { kind: "ready"; value: SavedCard[] } | { kind: "unavailable" };
  defaults: { shipping?: Address | null; billing?: Address | null };
};

const attentionMessages: Record<string, string> = {
  payment_unknown: "We are confirming a payment that may have been charged. No new payment will be attempted. Contact customer care for help.",
  payment_processing: "Your current payment is processing. We will update this schedule when it is confirmed.",
  payment_declined: "The payment was declined. Check your saved card before reviewing this schedule again.",
  price_above_maximum: "Current prices exceed your authorized maximum. Create a new schedule to approve a higher limit.",
  membership: "Your company membership needs attention. Contact customer care before restarting this schedule.",
  configuration: "Automatic purchasing is temporarily unavailable. Future orders are on hold.",
  card: "The saved card could not be authorized. Check your payment methods.",
  product: "A scheduled product is unavailable or cannot currently be shipped.",
  stock: "There is not enough available stock for this order. You have not been charged for a new order.",
  insufficient_stock: "There is not enough available stock for this order. You have not been charged for a new order.",
  rx_requires_invoice: "This schedule includes a prescription product. Prescription products are paid by invoice, so they cannot reorder automatically. Cancel this schedule, set up a new one without it, and order the prescription product from your cart.",
};

const occurrenceLabels: Record<string, string> = {
  prepared: "Preparing the next order",
  sending: "Payment is processing",
  unknown: "Payment needs confirmation",
  payment_pending: "Waiting for payment confirmation",
  paid: "Payment received. Preparing your order",
  ordered: "Order created",
  declined: "Payment declined",
  cancelled_before_charge: "Stopped before payment",
};

function unresolved(plan: Plan) {
  return !!plan.currentOccurrence && ["prepared", "sending", "unknown", "payment_pending", "paid"].includes(plan.currentOccurrence.state);
}

export function AutoReorders({ data, catalog, approved, cards, defaults }: AutoReordersProps) {
  const [setup, setSetup] = useState(false);
  const [created, setCreated] = useState(false);
  const intro = unavailableIntro({ enabled: data.availability.enabled, approved, hasPlans: data.plans.length > 0 });
  const canSetUp = intro === null;
  const active = data.plans.filter(plan => plan.state.kind === "active").length;
  const attention = data.plans.filter(plan => plan.state.kind === "attention").length;
  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-start justify-between gap-5 rounded-xl border border-border bg-bg p-5 sm:p-6">
        <div>
          <h2 className="font-display text-lg font-semibold text-ink">{intro?.title ?? "Routine supplies, on your terms"}</h2>
          <p role={intro ? "status" : undefined} className="mt-2 max-w-xl text-sm leading-6 text-ink-secondary">{intro?.body ?? "Each schedule uses your own saved card and delivery address. Your team can see the resulting orders, while you manage the authorization."}</p>
          {data.plans.length > 0 && <p className="mt-3 text-sm text-muted">{active} active{attention > 0 ? ` · ${attention} need attention` : ""}</p>}
          {!canSetUp && (
            <div className="mt-3 flex flex-wrap gap-x-5">
              <Link href="/account/products?filter=saved" className="inline-flex min-h-11 items-center text-sm font-semibold text-primary hover:underline">Order from saved products</Link>
              <ZoneLink href="/contact" className="inline-flex min-h-11 items-center text-sm font-medium text-ink-secondary hover:text-ink hover:underline">Contact customer care</ZoneLink>
            </div>
          )}
        </div>
        {canSetUp && !setup && (
          <Button onClick={() => { setSetup(true); setCreated(false); }}>Set up auto-reorder</Button>
        )}
      </section>

      {created && <p role="status" className="rounded-xl border border-primary/20 bg-primary-subtle p-4 text-sm text-ink">Your auto-reorder is set up. The first charge is on the date you approved.</p>}

      {setup && canSetUp && (
        cards.kind === "unavailable" ? (
          <div role="alert" className="rounded-xl border border-border bg-bg p-6 text-sm leading-6">
            We could not load your saved cards. <Link href="/account/payments" className="font-medium text-primary hover:underline">Check your payment methods</Link>, then return to set up your schedule.
            <Button variant="ghost" className="mt-3" onClick={() => setSetup(false)}>Close setup</Button>
          </div>
        ) : <AutoReorderForm catalog={catalog} cards={cards.value} defaults={defaults} consentVersion={data.consentVersion} onClose={() => setSetup(false)} onCreated={() => { setSetup(false); setCreated(true); }} />
      )}

      {(canSetUp || data.plans.length > 0) && (
        <section aria-labelledby="auto-reorders-heading" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="auto-reorders-heading" className="font-display text-lg font-semibold text-ink">Your schedules</h2>
            <p className="text-xs text-muted">Charges process at 12:00 UTC. Delivery dates vary.</p>
          </div>
          {data.plans.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-bg px-6 py-10 text-center">
              <h3 className="font-display text-base font-semibold text-ink">No auto-reorders yet</h3>
              <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-ink-secondary">Choose the supplies you use regularly, review the price and authorize a schedule. Nothing charges until you confirm.</p>
              <Link href="/account/products" className="mt-4 inline-flex min-h-11 items-center font-medium text-primary hover:underline">Build your product list</Link>
            </div>
          ) : data.plans.map(plan => <ScheduleCard key={`${plan.id}-${plan.revision}`} plan={plan} catalog={catalog} enabled={canSetUp} />)}
        </section>
      )}
    </div>
  );
}

function ScheduleCard({ plan, catalog, enabled }: { plan: Plan; catalog: AccountCatalog; enabled: boolean }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ kind: "success" | "error"; text: string } | null>(null);
  const [confirmation, setConfirmation] = useState<"cancel" | "resume" | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [reviewed, setReviewed] = useState(false);
  const occurrence = plan.currentOccurrence;
  const stateLabel = plan.state.kind === "attention" ? "Needs attention" : plan.state.kind.charAt(0).toUpperCase() + plan.state.kind.slice(1);

  function pause() {
    startTransition(async () => {
      const result = await pauseAutoReorder({ planId: plan.id });
      setMessage(result.ok
        ? { kind: "success", text: result.value.inFlight ? "Future charges are paused. The current payment may still complete." : "Auto-reorder paused. No future charge is scheduled." }
        : { kind: "error", text: result.message });
      if (result.ok) router.refresh();
    });
  }

  function reviewResume() {
    setMessage(null);
    startTransition(async () => {
      const result = await quoteAutoReorder({ lines: plan.lines.map(({ skuId, quantity }) => ({ skuId, quantity })), shipping: plan.shipping, billing: plan.billing });
      if (!result.ok) { setMessage({ kind: "error", text: result.message }); return; }
      setQuote(result.value); setReviewed(false); setConfirmation("resume");
    });
  }

  function confirm() {
    startTransition(async () => {
      if (confirmation === "cancel") {
        const result = await cancelAutoReorder({ planId: plan.id });
        setMessage(result.ok
          ? { kind: "success", text: result.value.inFlight ? "Future charges are cancelled. The current payment may still complete." : "Auto-reorder cancelled. No future charge is scheduled." }
          : { kind: "error", text: result.message });
        if (result.ok) { setConfirmation(null); router.refresh(); }
      } else if (confirmation === "resume" && quote && reviewed) {
        const result = await resumeAutoReorder({ planId: plan.id, reviewedQuoteFingerprint: quote.fingerprint });
        setMessage(result.ok ? { kind: "success", text: "Auto-reorder resumed. Missed dates will not create extra orders." } : { kind: "error", text: result.message });
        if (result.ok) { setConfirmation(null); router.refresh(); }
      }
    });
  }

  return (
    <article className="rounded-xl border border-border bg-bg p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${plan.state.kind === "active" ? "bg-primary-subtle text-primary" : "bg-surface text-ink-secondary"}`}>{stateLabel}</span>
          <h3 className="mt-3 break-words font-display text-lg font-semibold text-ink">{plan.name}</h3>
          <p className="mt-1 text-sm text-ink-secondary">{autoReorderCadences[plan.cadence]}{plan.state.kind === "active" ? ` · Next charge ${autoReorderDate(plan.nextAt)}` : " · No future charge scheduled"}</p>
        </div>
        <div className="text-sm sm:text-right">
          <p className="font-semibold text-ink">Up to {autoReorderMoney(plan.maximumCents)} per order</p>
          <p className="mt-1 text-ink-secondary">{plan.card.brand} ending in {plan.card.last4}</p>
        </div>
      </div>
      <ul className="mt-5 space-y-2 border-t border-border pt-4 text-sm">
        {plan.lines.map(line => {
          const product = catalog.rows.find(row => row.skuId === line.skuId);
          return <li key={line.skuId} className="flex items-baseline justify-between gap-4"><span className="min-w-0 break-words text-ink-secondary">{product?.title ?? "Product details unavailable"}</span><span className="shrink-0 font-medium text-ink">Qty {line.quantity}</span></li>;
        })}
      </ul>
      <p className="mt-4 text-sm leading-6 text-muted">Ship to {plan.shipping.firstName} {plan.shipping.lastName}, {plan.shipping.address1}, {plan.shipping.city}, {plan.shipping.state} {plan.shipping.postcode}.</p>
      {plan.state.kind === "attention" && <p role="status" className="mt-4 rounded-lg border border-border bg-surface p-3 text-sm leading-6">{attentionMessages[plan.state.reason] ?? "This schedule needs a review before another order can be placed. Contact customer care if you need help."}</p>}
      {occurrence && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-sm">
        <div><p className="font-medium text-ink">{occurrenceLabels[occurrence.state] ?? "Awaiting an order update"}</p><p className="mt-1 text-ink-secondary">{autoReorderDate(occurrence.dueAt)} · {autoReorderMoney(occurrence.totalCents)}</p></div>
        {occurrence.orderId && <Link href={`/account/orders/${occurrence.orderId}`} className="inline-flex min-h-11 items-center font-medium text-primary hover:underline">View order</Link>}
      </div>}
      <div className="mt-5 flex flex-wrap gap-2">
        {plan.state.kind === "active" && <Button variant="secondary" disabled={pending} onClick={pause}>{pending ? "Updating…" : "Pause"}</Button>}
        {(plan.state.kind === "paused" || plan.state.kind === "attention") && !unresolved(plan) && <Button variant="secondary" disabled={pending || !enabled} onClick={reviewResume}>{pending ? "Loading quote…" : "Review and resume"}</Button>}
        {plan.state.kind !== "cancelled" && <Button variant="ghost" disabled={pending} onClick={() => { setConfirmation("cancel"); setMessage(null); }}>Cancel schedule</Button>}
      </div>
      {confirmation && <div className="mt-4 rounded-lg border border-border bg-surface p-4">
        <h4 className="font-semibold text-ink">{confirmation === "cancel" ? "Cancel future orders?" : "Resume automatic purchases?"}</h4>
        {confirmation === "cancel" ? <p className="mt-2 text-sm leading-6 text-ink-secondary">This stops future charges. If the current payment has already started, that order may still complete. You can create a new schedule later.</p> : quote && <>
          <p className="mt-2 text-sm leading-6 text-ink-secondary">The current order total is {autoReorderMoney(quote.totalCents)}, including {autoReorderMoney(quote.shippingCents)} shipping and {autoReorderMoney(quote.taxCents)} tax. Your limit remains {autoReorderMoney(plan.maximumCents)}. Charges process at 12:00 UTC on future {autoReorderCadences[plan.cadence].toLowerCase()} dates.</p>
          {quote.totalCents > plan.maximumCents ? <p role="alert" className="mt-3 text-sm text-danger">This quote exceeds your limit. Cancel and create a new schedule to authorize a higher amount.</p> : <label className="mt-3 flex min-h-11 items-start gap-3 text-sm leading-6"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} className="mt-1 size-4 accent-primary" />I reviewed the price and authorize this schedule to resume automatic charges and shipment.</label>}
        </>}
        <div className="mt-4 flex flex-wrap gap-2"><Button disabled={pending || (confirmation === "resume" && (!reviewed || !quote || quote.totalCents > plan.maximumCents))} onClick={confirm}>{pending ? "Updating…" : confirmation === "cancel" ? "Confirm cancellation" : "Resume auto-reorder"}</Button><Button variant="ghost" disabled={pending} onClick={() => setConfirmation(null)}>Keep current state</Button></div>
      </div>}
      {message && <p role={message.kind === "error" ? "alert" : "status"} className={`mt-4 text-sm leading-6 ${message.kind === "error" ? "text-danger" : "text-ink-secondary"}`}>{message.text}</p>}
      <p className="mt-4 text-xs leading-5 text-muted">{enabled ? "To change products, addresses, the card or the spending limit, cancel this schedule and set up a new one." : "Schedules can’t be changed or resumed while new auto-reorders are unavailable. You can still pause or cancel."}</p>
    </article>
  );
}
