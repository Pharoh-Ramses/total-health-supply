/** How to pay an invoice by bank transfer. `instructions` is null until the operator sets them. */
export function BankTransfer({
  invoiceNumber,
  instructions,
}: {
  invoiceNumber: string;
  instructions: string | null;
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
      <p className="text-ink-secondary">
        Due on receipt. We ship your order as soon as the transfer arrives, and
        email you when it leaves.
      </p>
    </div>
  );
}
