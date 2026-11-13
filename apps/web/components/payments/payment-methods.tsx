"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import {
  removeCardAction,
  saveCardAction,
} from "@/app/actions/payment-methods";
import {
  SquareCardField,
  useSquareCard,
} from "@/components/checkout/square-card-field";
import {
  SavedCardSummary,
  cardBrandLabel,
} from "@/components/payments/saved-card-summary";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { SavedCard } from "@/lib/square/cards";
import type { SquarePublicConfig } from "@/lib/square/config";

type SaveRequest = Parameters<typeof saveCardAction>[0];

export function PaymentMethods({
  initialCards,
  config,
  email,
}: {
  initialCards: SavedCard[];
  config: SquarePublicConfig;
  email: string;
}) {
  const [cards, setCards] = useState(initialCards);
  const [adding, setAdding] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

  function remove(card: SavedCard) {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const result = await removeCardAction(card.id);
        if (!result.ok) {
          setError(result.message);
          return;
        }
        setCards((current) => current.filter((saved) => saved.id !== card.id));
        setConfirmId(null);
        setNotice("Card removed.");
      } catch {
        setError(
          "We could not confirm removal. Try again to safely finish removing this card.",
        );
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div className="flex items-center justify-between gap-4">
        <h2 className="font-display text-lg font-semibold text-ink">
          Your cards{" "}
          <span className="ml-1 text-sm font-normal text-muted">
            ({cards.length})
          </span>
        </h2>
        {!adding ? (
          <Button
            onClick={() => {
              setAdding(true);
              setNotice(null);
            }}
            disabled={pending}
          >
            Add a card
          </Button>
        ) : null}
      </div>
      {notice ? (
        <p
          role="status"
          className="rounded-md bg-primary-subtle p-4 text-sm text-ink"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <p
          role="alert"
          className="rounded-md border border-danger/30 bg-danger-subtle p-4 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}
      {cards.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-surface px-6 py-10 text-center">
          <p className="font-display text-lg font-medium text-ink">
            Ready for your next order
          </p>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-ink-secondary">
            Save a card for a quicker checkout. Your cards are private to your
            sign-in, even when you share a practice.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-bg">
          {cards.map((card) => (
            <li key={card.id} className="p-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <SavedCardSummary card={card} />
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  aria-label={`Remove ${cardBrandLabel(card.brand)} ending in ${card.last4}`}
                  onClick={() => {
                    setConfirmId(card.id);
                    setError(null);
                  }}
                >
                  Remove
                </Button>
              </div>
              {confirmId === card.id ? (
                <div className="mt-4 rounded-lg border border-border bg-surface p-4">
                  <p className="text-sm text-ink">
                    Remove this card from your account? You will need to enter
                    it again to use it at checkout.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={pending}
                      onClick={() => setConfirmId(null)}
                    >
                      Keep card
                    </Button>
                    <Button
                      size="sm"
                      disabled={pending}
                      onClick={() => remove(card)}
                    >
                      {pending ? "Removing…" : "Yes, remove card"}
                    </Button>
                  </div>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <AddCard
          config={config}
          email={email}
          onCancel={() => setAdding(false)}
          onSaved={(card) => {
            setCards((current) => [
              ...current.filter((saved) => saved.id !== card.id),
              card,
            ]);
            setAdding(false);
            setNotice("Card saved. You can now choose it at checkout.");
          }}
        />
      ) : null}
      <p className="text-xs leading-relaxed text-muted">
        Card details are securely stored by Square. Total Health Supply only
        displays the brand, last four digits, and expiration date.
      </p>
    </div>
  );
}

function AddCard({
  config,
  email,
  onSaved,
  onCancel,
}: {
  config: SquarePublicConfig;
  email: string;
  onSaved: (card: SavedCard) => void;
  onCancel: () => void;
}) {
  const card = useSquareCard(config);
  const [name, setName] = useState("");
  const [consent, setConsent] = useState(false);
  const [request, setRequest] = useState<SaveRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const busy = useRef(false);

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current || !consent) return;
    busy.current = true;
    setError(null);
    startTransition(async () => {
      try {
        const input = request ?? {
          sourceId: await card.tokenize({
            intent: "STORE",
            customerInitiated: true,
            sellerKeyedIn: false,
            billingContact: { email },
          }),
          idempotencyKey: crypto.randomUUID(),
          cardholderName: name.trim(),
        };
        setRequest(input);
        const result = await saveCardAction(input);
        if (result.ok) {
          onSaved(result.value);
          return;
        }
        if (!result.retryable) setRequest(null);
        setError(result.message);
      } catch {
        setError(
          "We could not finish saving your card. Check the details and try again. Retrying a submitted card will not save it twice.",
        );
      } finally {
        busy.current = false;
      }
    });
  }

  return (
    <form
      onSubmit={save}
      className="space-y-5 rounded-xl border border-border bg-surface p-5 sm:p-6"
      aria-labelledby="add-card-heading"
    >
      <div>
        <h2
          id="add-card-heading"
          className="font-display text-lg font-semibold text-ink"
        >
          Add a card
        </h2>
        <p className="mt-1 text-sm text-ink-secondary">
          Save securely for future orders. Adding a card does not charge it.
        </p>
      </div>
      {config.environment === "sandbox" ? (
        <p className="rounded-md border border-border bg-bg p-3 text-xs text-muted">
          Sandbox mode. Use 4111 1111 1111 1111, a future expiry, and any CVV
          and ZIP.
        </p>
      ) : null}
      <div hidden={request !== null}>
        <label
          htmlFor="saved-card-name"
          className="mb-2 block text-sm font-medium text-ink"
        >
          Name on card
        </label>
        <Input
          id="saved-card-name"
          autoComplete="cc-name"
          required
          maxLength={100}
          value={name}
          disabled={pending}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="mt-4">
          <SquareCardField card={card} />
        </div>
      </div>
      <label className="flex items-start gap-3 text-sm text-ink-secondary">
        <input
          type="checkbox"
          className="mt-1 size-4 shrink-0 accent-primary"
          checked={consent}
          disabled={pending || request !== null}
          onChange={(event) => setConsent(event.target.checked)}
          required
        />
        I authorize Total Health Supply to save this card with Square for future
        purchases I initiate.
      </label>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          disabled={
            pending || !consent || (!request && card.status.kind !== "ready")
          }
        >
          {pending ? "Saving…" : request ? "Retry saving card" : "Save card"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}
