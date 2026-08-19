import type { PortalAddress } from "@/lib/payload/commerce-types";
import { formatAddress } from "@/lib/commerce/format";

type AddressCardProps = {
  title: string;
  address: PortalAddress | null;
  emptyMessage: string;
};

export function AddressCard({ title, address, emptyMessage }: AddressCardProps) {
  const lines = formatAddress(address);

  return (
    <section className="rounded-lg border border-border bg-bg p-5">
      <h2 className="font-display text-lg font-semibold text-ink">{title}</h2>
      {lines.length > 0 ? (
        <address className="mt-4 space-y-1 not-italic font-display text-sm text-ink-secondary">
          {lines.map((line) => (
            <div key={line}>{line}</div>
          ))}
          {address?.phone ? (
            <div className="pt-2 text-ink">{address.phone}</div>
          ) : null}
          {address?.email ? (
            <div className="text-ink">{address.email}</div>
          ) : null}
        </address>
      ) : (
        <p className="mt-4 text-sm text-ink-secondary">{emptyMessage}</p>
      )}
    </section>
  );
}
