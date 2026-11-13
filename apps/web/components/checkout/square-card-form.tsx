"use client";

import { ZoneLink } from "@/components/zone-link";
import {
  paymentOutcome,
  readPaymentAttempt,
  type PaymentAttempt,
} from "@/lib/checkout/payment-attempt";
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
import {
  SquareCardField,
  useSquareCard,
} from "@/components/checkout/square-card-field";
import {
  isExpired,
  SavedCardSummary,
} from "@/components/payments/saved-card-summary";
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
import type { OwnedCardId, SavedCard } from "@/lib/square/cards";
import type { SquareRuntimeEnvironment } from "@/lib/square/config";
import { cn } from "@/lib/utils";

type SquareCardFormProps = {
  checkoutKey: string;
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
  savedCards: SavedCard[];
  cardsUnavailable: boolean;
};

export function SquareCardForm({
  checkoutKey,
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
  savedCards,
  cardsUnavailable,
}: SquareCardFormProps) {
  const router = useRouter();
  const storageKey = `ths-payment:v1:${checkoutKey}`;
  const [attempt, setAttempt] = useState<PaymentAttempt | null>(null);
  const submitting = useRef(false);

  const formErrorId = useId();
  const card = useSquareCard({ applicationId, locationId, webPaymentsSdkUrl });
  const [savedCardId, setSavedCardId] = useState<OwnedCardId | null>(
    savedCards.find((saved) => !isExpired(saved))?.id ?? null,
  );
  const [error, setError] = useState<string | null>(null);
  const [email, setEmail] = useState(initialEmail);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [shipping, setShipping] = useState(initialShipping);
  const [billing, setBilling] = useState(initialBilling);
  const [billingSameAsShipping, setBillingSameAsShipping] = useState(
    initialBillingSameAsShipping,
  );
  const [shippingErrors, setShippingErrors] = useState<CheckoutAddressErrors>(
    {},
  );
  const [billingErrors, setBillingErrors] = useState<CheckoutAddressErrors>({});
  const [subscribeTermsAccepted, setSubscribeTermsAccepted] = useState(false);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    function restore() {
      try {
        const raw = localStorage.getItem(storageKey);
        const saved = readPaymentAttempt(raw);
        if (raw && !saved) {
          setError(
            "We could not verify your previous payment attempt. Contact customer care before paying again.",
          );
          setAttempt(null);
          return;
        }
        setAttempt(saved ?? { kind: "ready", key: crypto.randomUUID() });
      } catch {
        setError(
          "Payment requires browser storage to prevent duplicate payments. Enable storage and reload, or contact customer care.",
        );
      }
    }
    restore();
    window.addEventListener("storage", restore);
    return () => window.removeEventListener("storage", restore);
  }, [storageKey]);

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
    if (submitting.current || !attempt || attempt.kind !== "ready") return;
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
          document
            .getElementById(checkoutAddressFieldId("shipping", shippingKey))
            ?.focus();
          return;
        }

        const billingKey = firstCheckoutAddressErrorKey(nextBillingErrors);
        if (billingKey) {
          document
            .getElementById(checkoutAddressFieldId("billing", billingKey))
            ?.focus();
        }
      });
      return;
    }

    submitting.current = true;
    startTransition(async () => {
      let sent = false;
      try {
        if (requireSubscribeTerms && !subscribeTermsAccepted) {
          throw new Error(
            "Accept the Subscribe & Save terms before completing checkout.",
          );
        }

        const source = savedCardId
          ? { cardId: savedCardId }
          : {
              sourceId: await card.tokenize({
                amount,
                currencyCode: currency,
                intent: "CHARGE",
                customerInitiated: true,
                sellerKeyedIn: false,
                billingContact: toSquareBillingContact(
                  resolvedBilling,
                  email.trim(),
                ),
              }),
            };

        // Web Locks serializes payment submission across tabs for this checkout.
        // The pending record survives refresh, timeout, and loss of the response.
        if (!navigator.locks) {
          throw new Error(
            "This browser cannot safely submit payment. Please use an up-to-date browser or contact customer care.",
          );
        }
        await navigator.locks.request(storageKey, async () => {
          const raw = localStorage.getItem(storageKey);
          const saved = readPaymentAttempt(raw);
          if (raw && (!saved || saved.kind !== "ready")) {
            setAttempt(saved);
            return;
          }
          const pending: PaymentAttempt = {
            kind: "pending",
            key: saved?.key ?? attempt.key,
          };
          localStorage.setItem(storageKey, JSON.stringify(pending));
          setAttempt(pending);
          sent = true;
          const response = await fetch("/api/checkout/square/payment", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...source,
              idempotencyKey: pending.key,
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

          const outcome = paymentOutcome(payload);
          if (outcome.kind === "not_charged") {
            const ready: PaymentAttempt = {
              kind: "ready",
              key: crypto.randomUUID(),
            };
            localStorage.setItem(storageKey, JSON.stringify(ready));
            setAttempt(ready);
            setError(outcome.message);
            return;
          }
          if (outcome.kind === "unknown") {
            setError(
              "We could not confirm the payment result. Please contact customer care before making another payment.",
            );
            return;
          }
          const received: PaymentAttempt = {
            kind: "received",
            key: pending.key,
            paymentId: outcome.paymentId,
          };
          localStorage.setItem(storageKey, JSON.stringify(received));
          setAttempt(received);
          if (!response.ok || !payload.ok) return;

          const successParams = new URLSearchParams({
            paymentId: outcome.paymentId,
          });
          if (payload.orderId) {
            successParams.set("orderId", payload.orderId);
          }
          if (payload.orderNumber) {
            successParams.set("orderNumber", payload.orderNumber);
          }

          router.push(`/checkout/success?${successParams.toString()}`);
          router.refresh();
        });
      } catch (payError) {
        const message =
          payError instanceof Error ? payError.message : "Payment failed.";
        setError(
          sent
            ? "We could not confirm the payment result. Please contact customer care before making another payment."
            : message,
        );
      } finally {
        submitting.current = false;
      }
    });
  }

  return (
    <form className="space-y-8" onSubmit={handlePay} noValidate>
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
              emailError &&
                "border-danger focus:border-danger focus:ring-danger/20",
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
            : "Secure card payment"}
        </div>
        {cardsUnavailable ? (
          <p role="status" className="mt-3 text-sm text-ink-secondary">
            Your saved cards could not be loaded. Reload to try again, or use a
            new card below.
          </p>
        ) : null}
        {savedCards.length > 0 ? (
          <div
            role="radiogroup"
            aria-label="Pay with"
            className="mt-4 divide-y divide-border overflow-hidden rounded-md border border-border"
          >
            {savedCards.map((saved) => {
              const expired = isExpired(saved);
              return (
                <PaymentChoice
                  key={saved.id}
                  checked={savedCardId === saved.id}
                  disabled={isPending || expired}
                  onSelect={() => setSavedCardId(saved.id)}
                >
                  <SavedCardSummary card={saved} />
                </PaymentChoice>
              );
            })}
            <PaymentChoice
              checked={savedCardId === null}
              disabled={isPending}
              onSelect={() => setSavedCardId(null)}
            >
              <span className="font-display text-sm font-medium text-ink">
                Use a new card
              </span>
            </PaymentChoice>
          </div>
        ) : null}
        {savedCardId === null ? (
          <div className="mt-4">
            <SquareCardField card={card} />
          </div>
        ) : null}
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

      {attempt && attempt.kind !== "ready" ? (
        <div
          role="status"
          className="space-y-2 rounded-md border border-border bg-surface p-4 text-sm text-ink"
        >
          <p>
            {attempt.kind === "received"
              ? "Payment received — we’re finalizing your order."
              : "Your payment result needs confirmation. Please do not pay again."}
          </p>
          <p>
            Reference:{" "}
            {attempt.kind === "received" ? attempt.paymentId : attempt.key}
          </p>
          <p>
            <ZoneLink href="/account/orders" className="text-primary underline">
              Check your orders
            </ZoneLink>{" "}
            or{" "}
            <ZoneLink href="/contact" className="text-primary underline">
              contact customer care
            </ZoneLink>{" "}
            with this reference.
          </p>
        </div>
      ) : null}

      <Button
        type="submit"
        size="lg"
        className="w-full sm:w-auto"
        disabled={
          !attempt ||
          attempt.kind !== "ready" ||
          (savedCardId === null && card.status.kind !== "ready") ||
          isPending ||
          (requireSubscribeTerms && !subscribeTermsAccepted)
        }
      >
        {isPending ? "Processing…" : `Pay $${amount}`}
      </Button>

      {environment === "sandbox" && savedCardId === null ? (
        <p className="text-xs text-muted">
          Test card: 4111 1111 1111 1111 · any future expiry · any CVV · any ZIP
        </p>
      ) : null}
    </form>
  );
}

function PaymentChoice({
  checked,
  disabled,
  onSelect,
  children,
}: {
  checked: boolean;
  disabled: boolean;
  onSelect: () => void;
  children: React.ReactNode;
}) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-center gap-3.5 px-4 py-3.5 transition-colors",
        checked ? "bg-primary-subtle/60" : "bg-bg hover:bg-surface",
        disabled && !checked && "cursor-not-allowed opacity-60 hover:bg-bg",
      )}
    >
      <input
        type="radio"
        name="checkout-payment-choice"
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className="size-4 shrink-0 border-border text-primary focus:ring-2 focus:ring-primary/20"
      />
      {children}
    </label>
  );
}
