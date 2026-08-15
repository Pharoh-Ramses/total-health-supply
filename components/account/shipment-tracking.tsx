import { formatCarrierLabel } from "@/lib/shipstation/tracking";
import { formatOrderDate } from "@/lib/commerce/format";
import type { PortalShipment } from "@/lib/payload/commerce-types";

export function ShipmentTracking({
  shipments,
}: {
  shipments: PortalShipment[];
}) {
  if (shipments.length === 0) {
    return null;
  }

  return (
    <section className="rounded-lg border border-border bg-bg p-5">
      <h2 className="font-display text-sm font-semibold text-ink">Shipping</h2>
      <ul className="mt-3 space-y-3">
        {shipments.map((shipment) => {
          const carrier = formatCarrierLabel(shipment.carrier);
          const tracking = (
            <span className="break-all font-display text-sm text-ink">
              {shipment.trackingNumber}
            </span>
          );

          return (
            <li key={`${shipment.carrier ?? "carrier"}-${shipment.trackingNumber}`}>
              <p className="font-display text-xs text-muted">
                {carrier}
                {shipment.shippedAt
                  ? ` · ${formatOrderDate(shipment.shippedAt)}`
                  : ""}
              </p>
              {shipment.trackingUrl ? (
                <a
                  href={shipment.trackingUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-flex max-w-full font-medium text-primary hover:underline"
                >
                  {tracking}
                </a>
              ) : (
                <p className="mt-1">{tracking}</p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
