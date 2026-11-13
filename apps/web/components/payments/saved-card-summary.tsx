import type { ReactNode } from "react";

import type { CardBrand, SavedCard } from "@/lib/square/cards";

const wordmark = "font-display font-bold leading-none text-white";

const BRANDS: Record<
  CardBrand,
  { label: string; className: string; mark: ReactNode }
> = {
  visa: {
    label: "Visa",
    className: "bg-[#1a1f71]",
    mark: (
      <span className={`${wordmark} text-[11px] italic tracking-tight`}>
        VISA
      </span>
    ),
  },
  mastercard: {
    label: "Mastercard",
    className: "bg-[#1c1c1c]",
    mark: (
      <span className="flex items-center" aria-hidden>
        <span className="size-3.5 rounded-full bg-[#eb001b]" />
        <span className="-ml-1.5 size-3.5 rounded-full bg-[#f79e1b] mix-blend-screen" />
      </span>
    ),
  },
  amex: {
    label: "American Express",
    className: "bg-[#006fcf]",
    mark: <span className={`${wordmark} text-[9px] tracking-wide`}>AMEX</span>,
  },
  discover: {
    label: "Discover",
    className: "bg-white ring-1 ring-inset ring-border",
    mark: (
      <span className="flex items-center gap-px font-display text-[7px] font-bold leading-none text-[#231f20]">
        DISC
        <span className="size-1.5 rounded-full bg-[#f48120]" />
        VER
      </span>
    ),
  },
  diners: {
    label: "Diners Club",
    className: "bg-[#0079be]",
    mark: <span className={`${wordmark} text-[10px]`}>DC</span>,
  },
  jcb: {
    label: "JCB",
    className: "bg-[#0b4ea2]",
    mark: <span className={`${wordmark} text-[10px] italic`}>JCB</span>,
  },
  unionpay: {
    label: "UnionPay",
    className: "bg-[#e21836]",
    mark: <span className={`${wordmark} text-[9px]`}>UP</span>,
  },
  other: {
    label: "Card",
    className: "bg-surface-raised ring-1 ring-inset ring-border",
    mark: (
      <span className="h-1 w-6 rounded-full bg-border-strong" aria-hidden />
    ),
  },
};

export function cardBrandLabel(brand: CardBrand): string {
  return BRANDS[brand].label;
}

export function CardBrandMark({ brand }: { brand: CardBrand }) {
  const { className, mark } = BRANDS[brand];
  return (
    <span
      aria-hidden
      className={`inline-flex h-7 w-11 shrink-0 items-center justify-center rounded-[5px] shadow-sm ${className}`}
    >
      {mark}
    </span>
  );
}

function formatExpiry(card: Pick<SavedCard, "expMonth" | "expYear">): string {
  return `${String(card.expMonth).padStart(2, "0")}/${String(card.expYear % 100).padStart(2, "0")}`;
}

export function isExpired(
  card: Pick<SavedCard, "expMonth" | "expYear">,
  now = new Date(),
): boolean {
  return (
    card.expYear * 12 + card.expMonth <
    now.getFullYear() * 12 + now.getMonth() + 1
  );
}

/** Brand mark, "Visa •••• 1111", and the expiry line, shared by the account page and checkout. */
export function SavedCardSummary({ card }: { card: SavedCard }) {
  const expired = isExpired(card);
  return (
    <span className="flex min-w-0 items-center gap-3.5">
      <CardBrandMark brand={card.brand} />
      <span className="min-w-0">
        <span className="block font-display text-sm font-medium text-ink">
          {cardBrandLabel(card.brand)}{" "}
          <span className="tabular-nums tracking-wider text-ink-secondary">
            •••• {card.last4}
          </span>
        </span>
        <span className="mt-0.5 block truncate text-xs text-muted">
          <span className={expired ? "font-medium text-danger" : undefined}>
            {expired ? "Expired" : "Expires"}{" "}
            <span className="tabular-nums">{formatExpiry(card)}</span>
          </span>
          {card.cardholderName ? <> · {card.cardholderName}</> : null}
        </span>
      </span>
    </span>
  );
}
