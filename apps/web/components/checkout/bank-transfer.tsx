export type OrderPaymentTerms = {
  kind: "net_30";
  netDays: number;
  dueDay: string;
  pastDue: boolean;
};

/** Formats a YYYY-MM-DD calendar day as "January 4, 2027" without timezone drift. */
export function formatDueDay(dueDay: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueDay);
  if (!match) return dueDay;
  return new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  ).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** How to pay an invoice by bank transfer. `instructions` is null until the operator sets them. */
export function BankTransfer({
  invoiceNumber,
  instructions,
  paymentTerms = null,
}: {
  invoiceNumber: string;
  instructions: string | null;
  paymentTerms?: OrderPaymentTerms | null;
}) {
  return (
    <div className="space-y-2 text-sm leading-6">
      {instructions ? (
        <p className="whitespace-pre-line text-ink">{instructions}</p>
      ) : (
        <p className="text-ink-secondary">
          We&apos;ll email you our bank account details for this transfer
          separately. Reply to your invoice email if you need them sooner.
        </p>
      )}
      <p className="text-ink">
        Use <span className="font-semibold">{invoiceNumber}</span> as the
        payment reference.
      </p>
      {paymentTerms ? (
        <p className="text-ink-secondary">
          Due {formatDueDay(paymentTerms.dueDay)} (Net {paymentTerms.netDays}).
          Your order is being prepared for shipment now, and we email you when
          it leaves.
        </p>
      ) : (
        <p className="text-ink-secondary">
          Due on receipt. We ship your order as soon as the transfer arrives,
          and email you when it leaves.
        </p>
      )}
    </div>
  );
}
