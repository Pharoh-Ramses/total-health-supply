"use client";

import { ChoiceOption } from "@/components/product-detail/choice-option";
import {
  SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT,
  SUBSCRIBE_AND_SAVE_TERMS_CHECKBOX_LABEL,
  SUBSCRIBE_AND_SAVE_TERMS_SUMMARY,
  SUBSCRIPTION_FREQUENCY_OPTIONS,
  isSubscriptionFrequency,
  type PurchaseType,
  type SubscriptionFrequency,
} from "@/lib/cart/subscribe";
import { formatPrice } from "@/lib/utils";

export const SUBSCRIBE_TERMS_ID = "subscribe-terms";
export const SUBSCRIBE_TERMS_HINT_ID = "subscribe-terms-hint";

type PurchaseOptionsProps = {
  purchaseType: PurchaseType;
  onPurchaseTypeChange: (type: PurchaseType) => void;
  oneTimePrice: number | null;
  subscribePrice: number | null;
  frequency: SubscriptionFrequency;
  onFrequencyChange: (frequency: SubscriptionFrequency) => void;
  nextDeliveryLabel: string;
  termsAccepted: boolean;
  onTermsAcceptedChange: (accepted: boolean) => void;
};

export function PurchaseOptions({
  purchaseType,
  onPurchaseTypeChange,
  oneTimePrice,
  subscribePrice,
  frequency,
  onFrequencyChange,
  nextDeliveryLabel,
  termsAccepted,
  onTermsAcceptedChange,
}: PurchaseOptionsProps) {
  return (
    <fieldset className="min-w-0">
      <legend className="font-display text-sm font-medium text-ink">
        Purchase options
      </legend>
      <div className="mt-2.5 grid gap-2 sm:grid-cols-2 md:grid-cols-1 lg:grid-cols-2">
        <ChoiceOption
          name="purchase-type"
          value="one_time"
          checked={purchaseType === "one_time"}
          onSelect={() => onPurchaseTypeChange("one_time")}
        >
          <span className="min-w-0 flex-1 font-display">
            <span className="block text-sm font-medium text-ink">
              One-time purchase
            </span>
            <span className="mt-0.5 block text-xs tabular-nums text-muted">
              {formatPrice(oneTimePrice)}
            </span>
          </span>
        </ChoiceOption>
        <ChoiceOption
          name="purchase-type"
          value="subscribe"
          checked={purchaseType === "subscribe"}
          onSelect={() => onPurchaseTypeChange("subscribe")}
        >
          <span className="min-w-0 flex-1 font-display">
            <span className="block text-sm font-medium text-ink">
              Subscribe &amp; Save
            </span>
            <span className="mt-0.5 block text-xs tabular-nums text-muted">
              {formatPrice(subscribePrice)} ·{" "}
              <span className="font-medium text-success-ink">
                Save {SUBSCRIBE_AND_SAVE_DISCOUNT_PERCENT}%
              </span>
            </span>
          </span>
        </ChoiceOption>
      </div>

      {purchaseType === "subscribe" ? (
        <div className="mt-2 space-y-3 rounded-md border border-border bg-surface px-4 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <label
              htmlFor="subscription-frequency"
              className="font-display text-sm font-medium text-ink"
            >
              Deliver
            </label>
            <span className="relative flex min-w-0 flex-1 sm:max-w-[14rem]">
              <select
                id="subscription-frequency"
                value={frequency}
                onChange={(event) => {
                  if (isSubscriptionFrequency(event.target.value)) {
                    onFrequencyChange(event.target.value);
                  }
                }}
                className="h-10 w-full min-w-0 appearance-none rounded-md border border-border-input bg-bg pl-3 pr-9 font-display text-sm text-ink transition-[border-color,box-shadow] duration-[var(--duration-fast)] hover:border-ink-secondary focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/25"
              >
                {SUBSCRIPTION_FREQUENCY_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <svg
                viewBox="0 0 16 16"
                className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                aria-hidden
              >
                <path d="M4.5 6.5 8 10l3.5-3.5" />
              </svg>
            </span>
          </div>

          <p className="font-display text-xs text-ink-secondary">
            Ships on our grouped delivery day. Cancel or pause anytime.
          </p>

          <details className="group font-display text-xs">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-sm font-medium text-primary hover:text-primary-hover [&::-webkit-details-marker]:hidden">
              <svg
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.75"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
                className="size-3.5 transition-transform duration-[var(--duration-fast)] group-open:rotate-90"
              >
                <path d="m6 4 4 4-4 4" />
              </svg>
              Subscription terms
            </summary>
            <div className="mt-2 space-y-2 leading-relaxed text-ink-secondary">
              <p>{SUBSCRIBE_AND_SAVE_TERMS_SUMMARY}</p>
              <p>
                First recurring delivery estimated {nextDeliveryLabel}. Cancel
                or pause anytime from your account.
              </p>
            </div>
          </details>

          <div className="border-t border-border pt-3">
            <label
              htmlFor={SUBSCRIBE_TERMS_ID}
              className="flex cursor-pointer items-start gap-3"
            >
              <input
                id={SUBSCRIBE_TERMS_ID}
                type="checkbox"
                checked={termsAccepted}
                onChange={(event) =>
                  onTermsAcceptedChange(event.target.checked)
                }
                aria-describedby={
                  termsAccepted ? undefined : SUBSCRIBE_TERMS_HINT_ID
                }
                className="mt-0.5 size-4 shrink-0 cursor-pointer rounded-sm border-border-input accent-primary"
              />
              <span className="font-display text-xs leading-relaxed text-ink">
                {SUBSCRIBE_AND_SAVE_TERMS_CHECKBOX_LABEL}
              </span>
            </label>
            {termsAccepted ? null : (
              <p
                id={SUBSCRIBE_TERMS_HINT_ID}
                className="mt-2 pl-7 font-display text-xs font-medium text-warning-ink"
              >
                Accept the terms to add this subscription to your cart.
              </p>
            )}
          </div>
        </div>
      ) : null}
    </fieldset>
  );
}
