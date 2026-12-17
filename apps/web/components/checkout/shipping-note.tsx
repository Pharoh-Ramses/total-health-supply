import { ZoneLink } from "@/components/zone-link";

export function ShippingNote() {
  return (
    <p className="mt-3 text-sm leading-5 text-ink-secondary">
      Shipping isn’t included in this amount. We arrange shipping after you order.
      For a freight estimate before you order,{" "}
      <ZoneLink href="/contact" className="text-primary underline">contact customer care</ZoneLink>.
    </p>
  );
}
