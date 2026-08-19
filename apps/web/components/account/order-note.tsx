import { parseOrderNote } from "@/lib/commerce/order-note";

export function OrderNote({ note }: { note: string }) {
  const { text, receiptUrl } = parseOrderNote(note);

  if (!text && !receiptUrl) {
    return null;
  }

  return (
    <section className="min-w-0 overflow-hidden rounded-lg border border-border bg-bg p-5">
      <h2 className="font-display text-sm font-semibold text-ink">Order note</h2>
      {text ? (
        <p className="mt-3 break-all font-display text-sm text-ink-secondary">
          {text}
        </p>
      ) : null}
      {receiptUrl ? (
        <a
          href={receiptUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-flex max-w-full font-display text-sm font-medium text-primary hover:underline"
        >
          View Square receipt
        </a>
      ) : null}
    </section>
  );
}
