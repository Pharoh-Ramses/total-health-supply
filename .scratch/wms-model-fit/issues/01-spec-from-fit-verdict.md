# Write the spec from the WMS model fit

Status: ready-for-agent

## Task

Write `.scratch/wms-model-fit/spec.md` from [the fit verdict](../../../docs/wms-model-fit.md) and [the glossary](../../../GLOSSARY.md).

The spec covers the model changes the verdict names:

- One actual on-hand. Free is actual on-hand minus reserved. Purchasing and the next order read free.
- A receipt adds incoming quantities to actual on-hand, then QuickBooks is updated from that quantity. A failed update leaves our quantity in place and is retried. A receipt does not reserve units to an unpaid procure quantity.
- The ShipStation send waits until the payment has settled. A pay-later order reserves its ship quantity on acceptance and holds it until shipment or an admin cancellation.
- A procurement task opens only once the order is paid, after free covers what it can of the waiting procure quantity.
- A purchase order is generated for the procurement tasks of one fulfillment order. It does not receive stock.

Bring `docs/architecture-wms.md` in line with the glossary. It still describes a separate warehouse count and `qbOnHand` as the quantity the order fork reads.

Screen layout and other client storefronts stay out of scope. ADR 0001 and ADR 0002 stay as they are.
