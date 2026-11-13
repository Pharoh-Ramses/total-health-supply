"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { api } from "@ths/backend/api";

import { createAutoReorder, quoteAutoReorder } from "@/app/actions/recurring";
import { autoReorderCadences, autoReorderMoney } from "@/components/account/auto-reorders-format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AccountCatalog } from "@/lib/commerce/account";
import type { SavedCard } from "@/lib/square/cards";

type Quote = FunctionReturnType<typeof api.recurring.quote>;
type Address = FunctionArgs<typeof api.recurring.quote>["shipping"];
type Cadence = FunctionArgs<typeof api.recurring.create>["cadence"];

const addressFields = [
  ["firstName", "First name"],
  ["lastName", "Last name"],
  ["address1", "Street address"],
  ["address2", "Apartment, suite"],
  ["city", "City"],
  ["state", "State"],
  ["postcode", "ZIP code"],
  ["country", "Country"],
] as const;

function blankAddress(source?: Address | null): Address {
  return {
    firstName: source?.firstName ?? "",
    lastName: source?.lastName ?? "",
    company: source?.company ?? "",
    address1: source?.address1 ?? "",
    address2: source?.address2 ?? "",
    city: source?.city ?? "",
    state: source?.state ?? "",
    postcode: source?.postcode ?? "",
    country: source?.country || "US",
    email: source?.email ?? "",
    phone: source?.phone ?? "",
  };
}

function addressPayload(address: Address): Address {
  const optional = (value: string | undefined) => {
    const trimmed = value?.trim();
    return trimmed ? trimmed : undefined;
  };
  return {
    firstName: address.firstName.trim(),
    lastName: address.lastName.trim(),
    company: optional(address.company),
    address1: address.address1.trim(),
    address2: optional(address.address2),
    city: address.city.trim(),
    state: address.state.trim().toUpperCase(),
    postcode: address.postcode.trim(),
    country: (address.country.trim() || "US").toUpperCase(),
    email: optional(address.email),
    phone: optional(address.phone),
  };
}

function earliestChargeDate(now = Date.now()) {
  const today = new Date(now).toISOString().slice(0, 10);
  return Date.parse(`${today}T12:00:00.000Z`) > now
    ? today
    : new Date(now + 86_400_000).toISOString().slice(0, 10);
}

export function AutoReorderForm({
  catalog,
  cards,
  defaults,
  consentVersion,
  onClose,
  onCreated,
}: {
  catalog: AccountCatalog;
  cards: SavedCard[];
  defaults: { shipping?: Address | null; billing?: Address | null };
  consentVersion: string;
  onClose: () => void;
  onCreated: () => void;
}) {
  const products = useMemo(
    () => [...catalog.rows].sort((a, b) => Number(b.saved) - Number(a.saved) || a.title.localeCompare(b.title)),
    [catalog.rows],
  );
  const [name, setName] = useState("Routine supplies");
  const [quantities, setQuantities] = useState<Record<string, string>>({});
  const [cadence, setCadence] = useState<Cadence>("monthly");
  const [firstDate, setFirstDate] = useState(earliestChargeDate);
  const [shipping, setShipping] = useState(() => blankAddress(defaults.shipping));
  const [billing, setBilling] = useState(() => blankAddress(defaults.billing ?? defaults.shipping));
  const [sameAddress, setSameAddress] = useState(!defaults.billing);
  const [cardId, setCardId] = useState<string>(cards[0]?.id ?? "");
  const [maximum, setMaximum] = useState("");
  const [consent, setConsent] = useState(false);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function selectedLines() {
    return products.flatMap((product) => {
      const quantity = Number(quantities[product.skuId] ?? "");
      return Number.isSafeInteger(quantity) && quantity > 0 ? [{ skuId: product.skuId, quantity }] : [];
    });
  }

  function invalidateQuote() {
    setQuote(null);
    setConsent(false);
  }

  function review() {
    const lines = selectedLines();
    const shippingAddress = addressPayload(shipping);
    const billingAddress = addressPayload(sameAddress ? shipping : billing);
    setMessage(null);
    startTransition(async () => {
      const result = await quoteAutoReorder({ lines, shipping: shippingAddress, billing: billingAddress });
      if (!result.ok) {
        setQuote(null);
        setMessage(result.message);
        return;
      }
      setQuote(result.value);
      setMaximum((current) => current || (result.value.totalCents / 100).toFixed(2));
      setConsent(false);
    });
  }

  function create() {
    if (!quote) return;
    const maximumCents = Math.round(Number(maximum) * 100);
    setMessage(null);
    startTransition(async () => {
      const result = await createAutoReorder({
        name,
        lines: quote.lines.map(({ skuId, quantity }) => ({ skuId, quantity })),
        cadence,
        firstDate,
        shipping: addressPayload(shipping),
        billing: addressPayload(sameAddress ? shipping : billing),
        cardId,
        quoteFingerprint: quote.fingerprint,
        maximumCents,
        consentVersion,
        consentAccepted: true,
      });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      onCreated();
    });
  }

  const quotedMaximum = quote ? Math.round(Number(maximum) * 100) : 0;
  const canCreate = !!quote && consent && Number.isSafeInteger(quotedMaximum) && quotedMaximum >= quote.totalCents && !!cardId;

  return (
    <section aria-labelledby="auto-reorder-setup" className="space-y-6 rounded-xl border border-border bg-bg p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="auto-reorder-setup" className="font-display text-lg font-semibold text-ink">Set up an auto-reorder</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-ink-secondary">Review the price before anything is saved. The first charge happens at 12:00 UTC on the date you choose. That date is not a delivery date.</p>
        </div>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>

      {products.length === 0 ? (
        <p className="text-sm leading-6 text-ink-secondary">
          Your practice list is empty. <Link href="/account/products" className="font-medium text-primary hover:underline">Add products</Link> before scheduling an order.
        </p>
      ) : (
        <fieldset className="space-y-3">
          <legend className="text-sm font-semibold text-ink">Products</legend>
          <ul className="divide-y divide-border rounded-lg border border-border">
            {products.map((product) => (
              <li key={product.skuId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium text-ink">{product.title}</span>
                  <span className="mt-1 block text-xs text-muted">SKU {product.sku}{product.saved ? " · Saved" : ""}</span>
                </span>
                <label className="flex items-center gap-2 text-xs text-ink-secondary">
                  Qty
                  <Input
                    inputSize="sm"
                    className="w-20"
                    inputMode="numeric"
                    min={0}
                    step={1}
                    value={quantities[product.skuId] ?? ""}
                    aria-label={`Quantity for ${product.title}`}
                    onChange={(event) => {
                      setQuantities((current) => ({ ...current, [product.skuId]: event.target.value }));
                      invalidateQuote();
                    }}
                  />
                </label>
              </li>
            ))}
          </ul>
        </fieldset>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <label className="space-y-2 text-sm font-medium text-ink sm:col-span-3">
          Schedule name
          <Input value={name} maxLength={100} onChange={(event) => { setName(event.target.value); invalidateQuote(); }} />
        </label>
        <label className="space-y-2 text-sm font-medium text-ink">
          Cadence
          <select
            value={cadence}
            className="h-11 w-full rounded-md border border-border bg-bg px-3 text-sm"
            onChange={(event) => { setCadence(event.target.value as Cadence); invalidateQuote(); }}
          >
            {Object.entries(autoReorderCadences).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="space-y-2 text-sm font-medium text-ink">
          First charge date
          <Input type="date" min={earliestChargeDate()} value={firstDate} onChange={(event) => { setFirstDate(event.target.value); invalidateQuote(); }} />
        </label>
        <label className="space-y-2 text-sm font-medium text-ink">
          Saved card
          <select
            value={cardId}
            className="h-11 w-full rounded-md border border-border bg-bg px-3 text-sm"
            onChange={(event) => setCardId(event.target.value)}
          >
            {cards.length === 0 ? <option value="">No saved card</option> : cards.map((card) => (
              <option key={card.id} value={card.id}>{card.brand} ending in {card.last4}</option>
            ))}
          </select>
        </label>
      </div>
      {cards.length === 0 && <p className="text-sm leading-6 text-ink-secondary">Add a card under <Link href="/account/payments" className="font-medium text-primary hover:underline">payment methods</Link> before authorizing a schedule.</p>}

      <div className="grid gap-6 lg:grid-cols-2">
        <AddressFields legend="Shipping address" address={shipping} onChange={(next) => { setShipping(next); invalidateQuote(); }} />
        <div className="space-y-3">
          <label className="flex min-h-11 items-center gap-3 text-sm">
            <input type="checkbox" className="size-4 accent-primary" checked={sameAddress} onChange={(event) => { setSameAddress(event.target.checked); invalidateQuote(); }} />
            Billing address matches shipping
          </label>
          {!sameAddress && <AddressFields legend="Billing address" address={billing} onChange={(next) => { setBilling(next); invalidateQuote(); }} />}
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={pending || products.length === 0} onClick={review}>{pending && !quote ? "Reviewing price…" : "Review price"}</Button>
      </div>

      {quote && (
        <div className="space-y-4 rounded-lg border border-border bg-surface p-4">
          <h3 className="font-semibold text-ink">Price to authorize</h3>
          <ul className="space-y-2 text-sm">
            {quote.lines.map((line) => (
              <li key={line.skuId} className="flex justify-between gap-4">
                <span className="min-w-0 break-words text-ink-secondary">{line.title} · Qty {line.quantity}</span>
                <span className="shrink-0 font-medium text-ink">{autoReorderMoney(line.lineTotalCents)}</span>
              </li>
            ))}
          </ul>
          <p className="text-sm leading-6 text-ink-secondary">
            Order total {autoReorderMoney(quote.totalCents)}. Shipping {autoReorderMoney(quote.shippingCents)} and tax {autoReorderMoney(quote.taxCents)}. The unit price is the lower of your approved company price and retail minus 5%, and those discounts are not stacked. Charges run at 12:00 UTC. Stock is held when the order is prepared. If stock is short, the card is not charged.
          </p>
          <label className="block max-w-xs space-y-2 text-sm font-medium text-ink">
            Maximum charge per order
            <Input inputMode="decimal" min={quote.totalCents / 100} step="0.01" value={maximum} onChange={(event) => setMaximum(event.target.value)} />
          </label>
          {quotedMaximum < quote.totalCents && <p role="alert" className="text-sm text-danger">The maximum must cover this order total.</p>}
          <label className="flex min-h-11 items-start gap-3 text-sm leading-6">
            <input type="checkbox" className="mt-1 size-4 accent-primary" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
            I authorize this card to be charged on this schedule, up to the maximum above, under consent {consentVersion}.
          </label>
          <Button disabled={pending || !canCreate} onClick={create}>{pending ? "Saving…" : "Authorize auto-reorder"}</Button>
        </div>
      )}
      {message && <p role="alert" className="text-sm leading-6 text-danger">{message}</p>}
    </section>
  );
}

function AddressFields({ legend, address, onChange }: { legend: string; address: Address; onChange: (address: Address) => void }) {
  return (
    <fieldset className="grid gap-3 sm:grid-cols-2">
      <legend className="mb-1 text-sm font-semibold text-ink sm:col-span-2">{legend}</legend>
      {addressFields.map(([key, label]) => (
        <label key={key} className="space-y-2 text-sm font-medium text-ink">
          {label}
          <Input
            value={address[key] ?? ""}
            autoComplete="off"
            onChange={(event) => onChange({ ...address, [key]: event.target.value })}
          />
        </label>
      ))}
    </fieldset>
  );
}
