"use client";

import Script from "next/script";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  SUBSCRIBE_AND_SAVE_TERMS_CHECKBOX_LABEL,
  SUBSCRIBE_AND_SAVE_TERMS_SUMMARY,
} from "@/lib/cart/subscribe";
import type { SquareRuntimeEnvironment } from "@/lib/square/config";

type SquareCardFormProps = {
  applicationId: string;
  locationId: string;
  environment: SquareRuntimeEnvironment;
  webPaymentsSdkUrl: string;
  amount: string;
  currency: "USD";
  requireSubscribeTerms?: boolean;
};

type BillingFields = {
  givenName: string;
  familyName: string;
  email: string;
  postalCode: string;
};

export function SquareCardForm({
  applicationId,
  locationId,
  environment,
  webPaymentsSdkUrl,
  amount,
  currency,
  requireSubscribeTerms = false,
}: SquareCardFormProps) {
  const router = useRouter();
  const cardRef = useRef<SquareCard | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [cardReady, setCardReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [subscribeTermsAccepted, setSubscribeTermsAccepted] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [billing, setBilling] = useState<BillingFields>({
    givenName: "",
    familyName: "",
    email: "",
    postalCode: "",
  });

  useEffect(() => {
    if (!scriptReady || cardRef.current) {
      return;
    }

    let cancelled = false;

    async function attachCard() {
      try {
        if (!window.Square) {
          throw new Error("Square Web Payments SDK failed to load.");
        }

        const payments = await window.Square.payments(applicationId, locationId);
        const card = await payments.card();
        await card.attach("#square-card-container");

        if (cancelled) {
          await card.destroy();
          return;
        }

        cardRef.current = card;
        setCardReady(true);
        setError(null);
      } catch (attachError) {
        const message =
          attachError instanceof Error
            ? attachError.message
            : "Unable to initialize Square card form.";
        setError(message);
      }
    }

    void attachCard();

    return () => {
      cancelled = true;
      const card = cardRef.current;
      cardRef.current = null;
      setCardReady(false);
      if (card) {
        void card.destroy();
      }
    };
  }, [applicationId, locationId, scriptReady]);

  function updateBilling<K extends keyof BillingFields>(
    key: K,
    value: BillingFields[K],
  ) {
    setBilling((current) => ({ ...current, [key]: value }));
  }

  function handlePay() {
    setError(null);

    startTransition(async () => {
      try {
        const card = cardRef.current;
        if (!card) {
          throw new Error("Card form is not ready yet.");
        }

        if (!billing.givenName.trim() || !billing.email.trim()) {
          throw new Error("Enter a first name and email for the test charge.");
        }

        if (requireSubscribeTerms && !subscribeTermsAccepted) {
          throw new Error(
            "Accept the Subscribe & Save terms before completing checkout.",
          );
        }

        const tokenResult = await card.tokenize({
          amount,
          currencyCode: currency,
          intent: "CHARGE",
          customerInitiated: true,
          sellerKeyedIn: false,
          billingContact: {
            givenName: billing.givenName.trim(),
            familyName: billing.familyName.trim() || undefined,
            email: billing.email.trim(),
            postalCode: billing.postalCode.trim() || undefined,
            countryCode: "US",
          },
        });

        if (tokenResult.status !== "OK" || !tokenResult.token) {
          const detail = tokenResult.errors?.[0]?.message;
          throw new Error(detail || "Card tokenization failed.");
        }

        const response = await fetch("/api/checkout/square/payment", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceId: tokenResult.token,
            idempotencyKey: crypto.randomUUID(),
            subscribeTermsAccepted: requireSubscribeTerms
              ? subscribeTermsAccepted
              : undefined,
            billing: {
              givenName: billing.givenName.trim(),
              familyName: billing.familyName.trim(),
              email: billing.email.trim(),
              postalCode: billing.postalCode.trim(),
            },
          }),
        });

        const payload = (await response.json()) as {
          ok?: boolean;
          paymentId?: string;
          orderId?: string;
          orderNumber?: string;
          error?: string;
        };

        if (!response.ok || !payload.paymentId) {
          throw new Error(payload.error || "Payment failed.");
        }

        const successParams = new URLSearchParams({
          paymentId: payload.paymentId,
        });
        if (payload.orderId) {
          successParams.set("orderId", payload.orderId);
        }
        if (payload.orderNumber) {
          successParams.set("orderNumber", payload.orderNumber);
        }

        router.push(`/checkout/success?${successParams.toString()}`);
        router.refresh();
      } catch (payError) {
        const message =
          payError instanceof Error ? payError.message : "Payment failed.";
        setError(message);
      }
    });
  }

  return (
    <div className="space-y-6">
      <Script
        src={webPaymentsSdkUrl}
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
        onError={() =>
          setError("Could not load the Square Web Payments SDK script.")
        }
      />

      <div className="rounded-md border border-border bg-surface px-4 py-3 text-sm text-ink-secondary">
        {environment === "sandbox"
          ? "Sandbox mode — use Square test cards. No real charges."
          : "Live Square credentials are active."}
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block space-y-1.5">
          <span className="font-display text-sm font-medium text-ink">
            First name
          </span>
          <Input
            value={billing.givenName}
            onChange={(event) => updateBilling("givenName", event.target.value)}
            autoComplete="given-name"
            required
          />
        </label>
        <label className="block space-y-1.5">
          <span className="font-display text-sm font-medium text-ink">
            Last name
          </span>
          <Input
            value={billing.familyName}
            onChange={(event) => updateBilling("familyName", event.target.value)}
            autoComplete="family-name"
          />
        </label>
        <label className="block space-y-1.5 sm:col-span-2">
          <span className="font-display text-sm font-medium text-ink">Email</span>
          <Input
            type="email"
            value={billing.email}
            onChange={(event) => updateBilling("email", event.target.value)}
            autoComplete="email"
            required
          />
        </label>
        <label className="block space-y-1.5">
          <span className="font-display text-sm font-medium text-ink">
            Postal code
          </span>
          <Input
            value={billing.postalCode}
            onChange={(event) => updateBilling("postalCode", event.target.value)}
            autoComplete="postal-code"
          />
        </label>
      </div>

      <div>
        <p className="mb-2 font-display text-sm font-medium text-ink">Card</p>
        <div
          id="square-card-container"
          className="min-h-[90px] rounded-md border border-border bg-bg px-3 py-3"
        />
        {!cardReady && !error ? (
          <p className="mt-2 text-sm text-muted">Loading secure card fields…</p>
        ) : null}
      </div>

      {requireSubscribeTerms ? (
        <div className="space-y-3 rounded-md border border-border bg-surface px-4 py-4">
          <p className="font-display text-sm font-medium text-ink">
            Subscribe &amp; Save terms
          </p>
          <p className="font-display text-xs leading-relaxed text-ink-secondary">
            {SUBSCRIBE_AND_SAVE_TERMS_SUMMARY}
          </p>
          <label
            htmlFor="checkout-subscribe-terms"
            className="flex cursor-pointer items-start gap-3"
          >
            <input
              id="checkout-subscribe-terms"
              type="checkbox"
              checked={subscribeTermsAccepted}
              onChange={(event) =>
                setSubscribeTermsAccepted(event.target.checked)
              }
              className="mt-1 size-4 shrink-0 rounded border-border text-primary focus:ring-2 focus:ring-primary/20"
            />
            <span className="font-display text-xs leading-relaxed text-ink">
              {SUBSCRIBE_AND_SAVE_TERMS_CHECKBOX_LABEL}
            </span>
          </label>
        </div>
      ) : null}

      {error ? (
        <p className="rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200">
          {error}
        </p>
      ) : null}

      <Button
        type="button"
        size="lg"
        className="w-full sm:w-auto"
        disabled={
          !cardReady ||
          isPending ||
          (requireSubscribeTerms && !subscribeTermsAccepted)
        }
        onClick={handlePay}
      >
        {isPending ? "Processing…" : `Pay $${amount}`}
      </Button>

      {environment === "sandbox" ? (
        <p className="text-xs text-muted">
          Test card: 4111 1111 1111 1111 · any future expiry · any CVV · any ZIP
        </p>
      ) : null}
    </div>
  );
}
