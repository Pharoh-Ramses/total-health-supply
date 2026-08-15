"use client";

import Script from "next/script";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";

import { AddressFields } from "@/components/checkout/address-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  SUBSCRIBE_AND_SAVE_TERMS_CHECKBOX_LABEL,
  SUBSCRIBE_AND_SAVE_TERMS_SUMMARY,
} from "@/lib/cart/subscribe";
import {
  checkoutAddressFieldId,
  firstCheckoutAddressError,
  firstCheckoutAddressErrorKey,
  validateCheckoutAddress,
  validateCheckoutEmail,
  type CheckoutAddress,
  type CheckoutAddressErrors,
  toSquareBillingContact,
} from "@/lib/checkout/address";
import type { SquareRuntimeEnvironment } from "@/lib/square/config";
import { cn } from "@/lib/utils";

type SquareCardFormProps = {
  applicationId: string;
  locationId: string;
  environment: SquareRuntimeEnvironment;
  webPaymentsSdkUrl: string;
  amount: string;
  currency: "USD";
  requireSubscribeTerms?: boolean;
  initialEmail: string;
  initialShipping: CheckoutAddress;
  initialBilling: CheckoutAddress;
  billingSameAsShipping: boolean;
};

export function SquareCardForm({
  applicationId,
  locationId,
  environment,
  webPaymentsSdkUrl,
  amount,
  currency,
  requireSubscribeTerms = false,
  initialEmail,
  initialShipping,
  initialBilling,
  billingSameAsShipping: initialBillingSameAsShipping,
}: SquareCardFormProps) {
  const router = useRouter();
  const formErrorId = useId();
  const cardRef = useRef<SquareCard | null>(null);
  const [scriptReady, setScriptReady] = useState(false);
  const [cardReady, setCardReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [shipping, setShipping] = useState(initialShipping);
  const [billing, setBilling] = useState(initialBilling);
  const [billingSameAsShipping, setBillingSameAsShipping] = useState(
    initialBillingSameAsShipping,
  );
  const [shippingErrors, setShippingErrors] = useState<CheckoutAddressErrors>({});
  const [billingErrors, setBillingErrors] = useState<CheckoutAddressErrors>({});
  const [subscribeTermsAccepted, setSubscribeTermsAccepted] = useState(false);
  const [isPending, startTransition] = useTransition();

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

  function updateShipping<K extends keyof CheckoutAddress>(
    key: K,
    value: CheckoutAddress[K],
  ) {
    setShipping((current) => ({ ...current, [key]: value }));
  }

  function updateBilling<K extends keyof CheckoutAddress>(
    key: K,
    value: CheckoutAddress[K],
  ) {
    setBilling((current) => ({ ...current, [key]: value }));
  }

  function handlePay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const nextEmailError = validateCheckoutEmail(email);
    const nextShippingErrors = validateCheckoutAddress(shipping);
    const resolvedBilling = billingSameAsShipping ? shipping : billing;
    const nextBillingErrors = billingSameAsShipping
      ? {}
      : validateCheckoutAddress(resolvedBilling);

    setEmailError(nextEmailError);
    setShippingErrors(nextShippingErrors);
    setBillingErrors(nextBillingErrors);

    const addressError =
      nextEmailError ||
      firstCheckoutAddressError(nextShippingErrors) ||
      firstCheckoutAddressError(nextBillingErrors);

    if (addressError) {
      setError(addressError);
      queueMicrotask(() => {
        if (nextEmailError) {
          document.getElementById("checkout-email")?.focus();
          return;
        }

        const shippingKey = firstCheckoutAddressErrorKey(nextShippingErrors);
        if (shippingKey) {
          document.getElementById(
            checkoutAddressFieldId("shipping", shippingKey),
          )?.focus();
          return;
        }

        const billingKey = firstCheckoutAddressErrorKey(nextBillingErrors);
        if (billingKey) {
          document.getElementById(
            checkoutAddressFieldId("billing", billingKey),
          )?.focus();
        }
      });
      return;
    }

    startTransition(async () => {
      try {
        const card = cardRef.current;
        if (!card) {
          throw new Error("Card form is not ready yet.");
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
          billingContact: toSquareBillingContact(resolvedBilling, email.trim()),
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
            email: email.trim(),
            shipping,
            billing: resolvedBilling,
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
    <form className="space-y-8" onSubmit={handlePay} noValidate>
      <Script
        src={webPaymentsSdkUrl}
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
        onError={() =>
          setError("Could not load the Square Web Payments SDK script.")
        }
      />

      <fieldset className="min-w-0 w-full">
        <legend className="font-display text-lg font-semibold text-ink">
          Contact
        </legend>
        <p className="mt-1 text-sm text-ink-secondary">
          Order confirmation and shipping updates go here.
        </p>
        <div className="mt-4">
          <label
            htmlFor="checkout-email"
            className="mb-1.5 block font-display text-sm font-medium text-ink"
          >
            Email
          </label>
          <Input
            id="checkout-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            required
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? "checkout-email-error" : undefined}
            className={cn(
              emailError && "border-danger focus:border-danger focus:ring-danger/20",
            )}
          />
          {emailError ? (
            <p
              id="checkout-email-error"
              className="mt-1.5 font-display text-xs text-danger"
            >
              {emailError}
            </p>
          ) : null}
        </div>
      </fieldset>

      <fieldset className="min-w-0 w-full">
        <legend className="font-display text-lg font-semibold text-ink">
          Shipping address
        </legend>
        <p className="mt-1 text-sm text-ink-secondary">
          Where this order should be delivered.
        </p>
        <div className="mt-4">
          <AddressFields
            idPrefix="shipping"
            autoCompletePrefix="shipping"
            address={shipping}
            errors={shippingErrors}
            disabled={isPending}
            onChange={updateShipping}
          />
        </div>
      </fieldset>

      <fieldset className="min-w-0 w-full">
        <legend className="font-display text-lg font-semibold text-ink">
          Billing address
        </legend>
        <p className="mt-1 text-sm text-ink-secondary">
          Used for the card on this payment.
        </p>
        <label
          htmlFor="billing-same-as-shipping"
          className="mt-4 flex cursor-pointer items-start gap-3"
        >
          <input
            id="billing-same-as-shipping"
            type="checkbox"
            checked={billingSameAsShipping}
            onChange={(event) => {
              const checked = event.target.checked;
              setBillingSameAsShipping(checked);
              if (checked) {
                setBillingErrors({});
              }
            }}
            className="mt-1 size-4 shrink-0 rounded border-border text-primary focus:ring-2 focus:ring-primary/20"
          />
          <span className="font-display text-sm text-ink">
            Same as shipping address
          </span>
        </label>
        {!billingSameAsShipping ? (
          <div className="mt-4">
            <AddressFields
              idPrefix="billing"
              autoCompletePrefix="billing"
              address={billing}
              errors={billingErrors}
              disabled={isPending}
              onChange={updateBilling}
            />
          </div>
        ) : null}
      </fieldset>

      <fieldset className="min-w-0 w-full">
        <legend className="font-display text-lg font-semibold text-ink">
          Payment
        </legend>
        <div className="mt-4 rounded-md border border-border bg-surface px-4 py-3 text-sm text-ink-secondary">
          {environment === "sandbox"
            ? "Sandbox mode — use Square test cards. No real charges."
            : "Live Square credentials are active."}
        </div>
        <div className="mt-4">
          <p className="mb-2 font-display text-sm font-medium text-ink">Card</p>
          <div
            id="square-card-container"
            className="min-h-[90px] rounded-md border border-border bg-bg px-3 py-3"
          />
          {!cardReady && !error ? (
            <p className="mt-2 text-sm text-muted">Loading secure card fields…</p>
          ) : null}
        </div>
      </fieldset>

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
        <p
          id={formErrorId}
          role="alert"
          className="rounded-md border border-danger/30 bg-danger-subtle px-4 py-3 text-sm text-danger"
        >
          {error}
        </p>
      ) : null}

      <Button
        type="submit"
        size="lg"
        className="w-full sm:w-auto"
        disabled={
          !cardReady ||
          isPending ||
          (requireSubscribeTerms && !subscribeTermsAccepted)
        }
      >
        {isPending ? "Processing…" : `Pay $${amount}`}
      </Button>

      {environment === "sandbox" ? (
        <p className="text-xs text-muted">
          Test card: 4111 1111 1111 1111 · any future expiry · any CVV · any ZIP
        </p>
      ) : null}
    </form>
  );
}
