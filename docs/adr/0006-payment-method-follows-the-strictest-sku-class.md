# Payment method follows the strictest SKU class

THS stopped charging cards for prescription (Rx) products. A pure function, `paymentPlan` in `packages/backend/convex/lib/payment.ts`, decides how a cart pays. It drops the lines the buyer may not order, and the strictest `distributionClass` among the rest picks one method from one table, `METHOD_BY_CLASS`. Today `otc` pays by card, `provider_only` pays by invoice and bank transfer, and `unclassified` is never sold.

## One method per cart, from one table

A cart with any Rx line pays by invoice as a whole. Splitting a mixed cart into a card charge and an invoice would double the receipts, the refunds, and the shipments for one order, and the underwriter only asks that no Rx product is charged to a card. The table is the only place that maps a class to a method, so a later class (such as `restricted`) or a specialty Rx processor changes one row.

## Lines the buyer may not order are removed, with a reason

Rx lines need Rx approval for the ship-to state, derived from a verified, current license on an approved membership (`rxAccess`). Without it the plan removes those lines and records why (`no_license`, `not_approved`, `expired`, `other_state`, or `not_sold`), and the rest of the cart pays as if they were never there. Checkout shows each removed line with its reason, a revised total, and a link to request access. Removed lines stay in the cart.

## Both payment paths ask the same function

The plan is computed on the server for the ship-to state on every submit. The Square payment route refuses before it charges when the plan is not `card`, or when the total differs from what the buyer saw. The invoice path is an internal storefront command, `checkout.placeInvoice`, because the Next server prices the cart. It recomputes the plan inside the same Convex mutation that creates the storefront order, the unpaid fulfillment order, and the issued invoice, and it is idempotent on the checkout attempt key. Automatic reorders charge saved cards, so a schedule that holds a non-card line is refused (`rx_requires_invoice`).

We considered a payment method per SKU with no ordering, and checking eligibility only in the browser. A per-SKU method gives a mixed cart two answers. A browser-only check lets a tampered request charge a card for an Rx product.
