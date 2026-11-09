# WMS model fit

Fit verdict for the THS admin stories. For each story it says whether the domain model already carries it, and names the model change where it does not. Terms are the ones in `GLOSSARY.md`. Why listed stays in stock, and why actual on-hand is recorded here, are ADR 0001 and ADR 0002.

Screen layout is out of scope. Other client storefronts are out of scope. This verdict is THS only.

`docs/architecture-wms.md` still describes a separate warehouse count and `qbOnHand` as the quantity the order fork reads. The spec follows this verdict and the glossary.

## Stories

### Listed inventory

The model carries it. Listed is a SKU shown on the storefront, always as in stock.

### Compare listed and actual

Model change. The comparison is each listed SKU beside its actual on-hand. Free is actual on-hand minus reserved. Purchasing and the next order read free. There is no third stored quantity beside actual on-hand.

### Add a product

The model carries it. Adding a product creates a SKU.

### Remove a product

The staff workflow separates unpublishing from archiving. Unpublishing removes the THS listing and preserves the SKU and history. Archiving also unpublishes and hides the product from the default staff view. Existing reservations and purchasing records remain. See [the staff workflow](wms-staff-workflow.md).

### Sync a receipt to QuickBooks

Model change. A receipt is incoming quantities added to actual on-hand, not a replacement of the current quantity. QuickBooks is updated from the new actual on-hand. A failed update leaves our quantity in place and is retried. A receipt reserves units to a paid fulfillment order's unmet quantity, and it leaves units free when that procure quantity is still unpaid.

### THS orders

The model carries it. The admin list is fulfillment orders from the THS storefront. The storefront order stays the shopper record.

### Order detail

The model carries it. The detail is that fulfillment order: its ship quantity, procure quantity, payment, and ShipStation send.

### ShipStation when paid

Model change. The ShipStation send waits until the order is paid. Paid means the payment has settled. A pay-later order reserves its ship quantity on acceptance and holds that reservation until the order ships or an admin cancels it. There is no automatic expiry. A successful send keeps the id the detail link uses.

### Products to procure

Model change. A procurement task is the procure quantity left after free is reserved, and only once the order is paid. An unpaid pay-later procure quantity is not yet a task. On settle, free is reserved against the waiting procure quantity first.

### Purchase order

Model change. A purchase order is a document generated for the procurement tasks of one fulfillment order. It does not receive stock, and it cannot be generated before the order is paid.

## Rules the spec carries with those stories

- A manual change sets actual on-hand and leaves reserved in place. Actual on-hand cannot be set below reserved.
- Accepting an order reserves its ship quantity from free, paid or unpaid. The procure quantity is the rest.
- When reserved units leave, including units received for a paid order, actual on-hand and reserved decrease together, and free stays the same.
- Cancellation returns the reserved quantity to free, ends any remaining procure quantity, and leaves actual on-hand the same.
- A failed payment returns the order to unpaid, releases only the quantity reserved at settle, and cancels any procurement task not yet on a purchase order. The acceptance reservation stays. A shipment or purchase order already sent cannot be undone, and the order is flagged for an admin to follow up with the customer.

## Follow-up

Write the spec from this verdict. The ticket is [Write the spec from the WMS model fit](../.scratch/wms-model-fit/issues/01-spec-from-fit-verdict.md). It covers the model changes named above, and it replaces the separate warehouse count and `qbOnHand` in `docs/architecture-wms.md` with actual on-hand. Screen layout and other client storefronts stay out of scope.
