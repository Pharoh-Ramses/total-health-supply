# WMS operating plan

Status is a proposal grounded in the November 4, 2026 discovery session. This document records the new requirements and proposed build sequence. It does not describe completed functionality or authorize production changes.

## Goal and confirmed workflow

The WMS owns physical inventory, customer fulfillment, and the work needed to buy missing products. THS sells the listed catalog even when the warehouse holds none of a SKU. QuickBooks receives inventory updates from the WMS. ShipStation handles shipping after payment and stock readiness.

The user confirmed these requirements in this session:

- The CSV records goods physically received at our warehouse.
- Vendors deliver missing products to our warehouse. We then ship to the customer.
- Customers can pay immediately or choose pay later through an invoice.
- Missing products are purchased only after the customer pays.
- No customer shipment leaves before payment.
- Every listed product appears in stock on the storefront.
- A hybrid order generates a purchase list for the quantities missing from warehouse stock. The list can exist before payment; purchasing remains blocked until payment.
- Receiving records acquisition cost as well as quantity.
- Customers see a standard price and can request a better quote. The WMS keeps each client's negotiated product prices.
- Product weights and dimensions belong in the WMS and feed ShipStation. Staff can progressively record measurements as shipments go out.
- The preferred payment solution also handles taxes. Its exact scope remains a provider-selection requirement.

The payment processor and its supported payment methods remain undecided. Square code already exists, but that does not settle the provider choice or establish ACH support.

## Stock ownership

Use one physical stock balance per SKU and warehouse location. QuickBooks synchronization status never changes that balance or determines what we can allocate.

- Actual on-hand is the physical quantity recorded in the WMS.
- Reserved is the part assigned to open fulfillment orders.
- Free is actual on-hand minus reserved.
- Incoming is the unreceived quantity on vendor purchase orders. Incoming is not on-hand.
- Uncovered demand is the ordered quantity still lacking a reservation or an incoming purchase allocation.

Actual on-hand and reserved must stay nonnegative. Reserved cannot exceed actual on-hand. Each reservation belongs to an order line. Recording a receipt adds on-hand. Shipping reserved units reduces on-hand and reserved together. Cancellation releases reservations without changing on-hand.

Storefront visibility is separate from all these quantities. A listed product remains shown as in stock. The dashboard still shows its real warehouse quantity and purchasing need.

## Order, payment, and purchasing records

Use separate lifecycles rather than one order status that tries to describe everything.

| Record | Proposed information |
| --- | --- |
| Fulfillment order | Customer, destination, source order ID, line quantities, prices captured at purchase, cancellation and completion state. |
| Payment | Provider reference, amount, currency, pending or confirmed status, failures, refunds, and event history. |
| Invoice | Customer order, immutable issued amounts, amount due, due date, and payment reference. A customer invoice is separate from a vendor purchase order. |
| Reservation | Order line, SKU, warehouse location, and reserved quantity. |
| Procurement demand | Paid order line and the shortage still requiring a purchase. |
| Vendor purchase order | Vendor, ordered quantities, costs, demand allocations, and quantities received or cancelled. |
| Receipt batch | Receipt reference, vendor, source file, validated rows, acquisition costs, posted movements, and actor. Each row identifies a SKU and received quantity. |
| Receipt cost | Receipt line, purchase unit and conversion, quantity, currency, unit acquisition cost, allocated inbound charges, cost status, and correction history. |
| Quote request | Client, requested products and quantities, requested terms, quoted prices, approval, expiry, and acceptance history. |
| Client price agreement | Client and SKU, approved unit price, currency, quantity conditions, effective dates, and the accepted quote that established it. |
| Shipping profile | SKU, measured unit, product weight and dimensions with units, source, verification date, and packaging constraints. |
| Shipping rate quote | Cart and address version, proposed packages, carrier service, returned charge and currency, quote time, and validity. |
| Shipment | Order line quantities, ShipStation reference, label and dispatch state, and tracking. |
| Integration job | Destination, business operation ID, ordered version, attempts, last error, and confirmed external reference. |

A payment attempt, an issued invoice, or a browser redirect does not make an order paid. A trusted processor confirmation or an authorized, auditable reconciliation of an external payment establishes the fulfillment payment gate. Exact card and ACH release rules must match the selected provider.

## Proposed operating flow

1. Accept the customer order and capture its applicable client or standard prices. Immediate payment and pay-later invoicing feed the same fulfillment order.
2. Hold the unpaid order. Generate a purchase list for the stock shortage, but do not authorize vendor purchasing or customer shipping.
3. Confirm payment and record the event once. Allocate current free stock before calculating the remaining shortage.
4. Create procurement demand only for the remaining shortage. An operator reviews a vendor purchase order before placing the purchase.
5. Record the vendor shipment as incoming. Do not add physical stock yet.
6. Preview and validate the receipt CSV when the goods arrive. Post the receipt once, add actual on-hand, and allocate the received stock to waiting paid demand.
7. Queue QuickBooks synchronization from the committed WMS change. A QuickBooks outage leaves the warehouse receipt intact and exposes a retryable failure.
8. Release the order to ShipStation only when payment and the required physical reservations are confirmed. Recheck the gates when the send executes.
9. Record actual dispatched quantities once. Reduce on-hand and reservations for those quantities. Mark the order complete only when all required lines are fulfilled or explicitly resolved.

The proposed first release ships an order together when all lines are ready. Partial shipments need an explicit product decision before implementation.

The earlier glossary reserves stock for unpaid pay-later orders indefinitely. That is an existing documented policy, not a decision reconfirmed here. Keep it as a compatibility constraint during design until the user decides whether unpaid orders should hold stock. Neither policy permits unpaid purchasing or shipping.

## Receipt CSV contract

The receipt upload must be separate from the current catalog upload. Catalog changes and physical receipts have different effects.

Proposed receipt fields are SKU, received quantity, acquisition unit cost, currency, vendor, and a receipt reference. A purchase order reference connects received quantities and costs to incoming purchases where known. A sample vendor file is still needed to finalize column mapping and units of measure.

Preview every row and show the total stock change before posting. Reject unknown SKUs, invalid quantities, and conflicting receipt references. Resolve duplicate SKU rows explicitly. The proposed first release posts the validated batch atomically instead of silently skipping invalid rows.

Use a durable receipt identity and row identities to prevent double posting after retries. A file hash can warn about duplicate uploads, but it cannot identify a receipt by itself because two real deliveries can contain identical rows. An interrupted retry must return the original posting result. Corrections create auditable compensating movements rather than rewriting receipt history.

## Purchase lists and hybrid orders

A purchase list explains the unmet quantity on each order line. It is a planning record, not a submitted vendor purchase order or permission to spend money. Even an order entirely missing from stock needs this list.

The list separates quantities already reserved, allocated to incoming purchases, and still needing a purchase. Recalculate uncovered demand after allocation changes and payment confirmation. Link each purchase quantity to the demand it covers so a later receipt, cancellation, or retry cannot trigger a duplicate buy.

## Acquisition costs and negotiated prices

Store acquisition cost on each receipt line instead of overwriting one cost on the SKU. The same SKU can arrive at different prices. Preserve the cost history and identify provisional costs when a final vendor invoice or freight charge is not available. Unknown cost must not become zero cost.

The proposed negotiation view shows the latest receipt cost, a clearly labeled inventory cost basis, and the expected replacement cost for quantities that need procurement. Choose the inventory valuation method with the accounting setup before implementation. Record unit and currency conversions explicitly so a case cost cannot be mistaken for a per-unit cost.

Purchase price alone does not establish a profitable floor. The proposed pricing calculation includes allocated inbound freight, packaging, handling, payment fees, and outbound shipping not recovered from the customer. Keep customer-paid shipping revenue and shipping expense separate. Mark estimates and missing costs. A final cost adjustment must not silently change an accepted customer price.

The proposed first release displays estimated contribution and warns when a quote falls below the configured target. A below-target approval rule and target margin remain business decisions. Do not describe this contribution estimate as guaranteed net profit.

Every product retains its standard price and a request-a-quote action. Link requests to the client, requested SKUs, quantities, and delivery destination. An accepted quote can establish a recurring client price agreement or a one-order price, with that scope recorded explicitly. Requesting a quote alone does not reserve stock, purchase goods, or create a paid order.

For a qualifying repeat purchase, the proposed precedence is the active client price agreement, then the standard price. Validate quantity and effective-date conditions on the server. Define promotion precedence before combining discounts. Snapshot the agreed unit price, price source, and terms on the order and invoice. Later agreement changes affect future orders only. Cost and margin data remain staff-only.

## Shipping measurements and customer rates

Record product weight and length, width, and height against an explicit sell unit. A case and an individual unit may need different profiles. Store unknown measurements as unknown. Record measured values, their source, and who verified them as staff handle products.

Product measurements support a proposed packing plan. A shipment needs package measurements, including the box and packing material. Do not add product dimensions together to invent a box size. Maintain box profiles and save the actual packed dimensions and weight separately for each shipment.

At checkout or quote preparation, propose packages from the cart and request rates using the destination, warehouse origin, package details, and eligible carrier services. Rate shopping must work before payment without releasing a shipment or buying a label. Payment and physical-readiness gates still control fulfillment release.

The [ShipStation rate-shopping documentation](https://docs.shipstation.com/rate-shopping) supports displaying rates at checkout. Its [size and weight documentation](https://docs.shipstation.com/apis/shipengine/docs/shipping/size-and-weight) requires package-level measurements for accurate rates and describes possible carrier adjustments when measurements are wrong. A live rate is a quote based on the proposed package, not a guarantee of the final carrier bill.

When required measurements are missing, the proposed fallback is a manual shipping quote before payment. Keep the product listed and let the customer request that quote. Never represent a placeholder weight or an unverified estimate as an actual shipping cost. An estimated-rate checkout alternative needs an explicit charging and shortfall policy.

Save the selected service, quoted shipping charge, package assumptions, and quote time on the order. Re-rate when the cart, destination, or package assumptions change and when the provider requires quote refresh. Record label cost and later carrier adjustments separately. Do not silently charge the customer more after payment.

## Taxes and payment-provider selection

Treat tax calculation, collection, filing, and remittance as separate capabilities to verify. The preferred solution automates all required parts, whether through the payment provider or an integrated tax service. Selecting a payment API alone does not establish that scope. For example, [Stripe's collected-tax documentation](https://support.stripe.com/questions/what-happens-to-the-funds-after-tax-is-collected-on-stripe?locale=en-GB) distinguishes collection from reporting, filing, and remittance. This example is not a provider recommendation.

Provider evaluation must cover the business's products, selling regions, supported payment methods, client exemption or resale documentation, and both immediate checkout and invoice payments. Keep calculation references and the accepted tax breakdown on each order and invoice. Refresh tax when a quote's address or prices change before acceptance. The WMS stores the result and reconciliation references rather than maintaining its own tax-rate table.

## Dashboard work queues

The home page should answer what needs action now. Each queue links to the affected records and explains the block.

- Awaiting payment shows unpaid invoices, pending payments, and age.
- Ready to purchase shows paid shortages after free stock has been allocated.
- Awaiting vendor delivery shows outstanding purchase quantities and expected arrival when known.
- Ready to ship shows paid orders with their required physical stock reserved.
- Exceptions shows failed payments after purchasing, paid orders missing fulfillment, stock mismatches, and failed integration jobs.
- Quote requests shows client pricing requests, draft offers, expiry, and approvals.
- Missing measurements and costs shows SKUs that need staff input before reliable quotes can be offered.

The inventory desk shows listed status, actual on-hand, reserved, free, incoming, and uncovered paid demand per SKU. Receiving has its own CSV preview and batch history. Order detail connects payment, invoice, reservations, purchases, receipts, shipment, and integration history.

The client desk shows negotiated products, agreed prices, conditions, and quote history. Authorized staff see receipt costs, replacement-cost estimates, and estimated contribution while preparing an offer. Customer-facing screens expose the applicable selling prices without acquisition costs.

Search, filters, and pagination must work across the full catalog. Dashboard totals must come from complete backend aggregates rather than the first page of list results.

## Current implementation evidence

These observations come from source inspection, not a deployed-system test.

- [Fulfillment submit](../packages/backend/convex/fulfillment.ts) splits lines using `qbOnHand`, then reserves against a separate warehouse balance. It creates procurement tasks and schedules ShipStation without a paid check.
- [Manual shipping](../packages/backend/convex/fulfillment.ts) lacks a paid check and marks the whole order shipped after consuming the original ship quantities.
- [Payments](../packages/backend/convex/payments.ts) only changes a payment status field. It does not perform allocation or release downstream work.
- [Procurement](../packages/backend/convex/procurement.ts) records ordered and received states. Marking a task received does not add warehouse stock.
- [QuickBooks functions](../packages/backend/convex/qbo.ts) look up item IDs. They do not implement external inventory synchronization.
- [CSV upload](../apps/wms/app/(portal)/upload/page.tsx) updates catalog rows, including an optional `qbOnHand`. It is not physical receiving.
- [Checkout handoff](../apps/web/lib/commerce/record-square-order.ts) catches fulfillment submission failures after recording the shopper order. Recovery needs durable tracking.
- [Overview](../apps/wms/app/(portal)/page.tsx) computes counts from bounded list queries. [Inventory](../packages/backend/convex/inventory.ts) defaults to 100 rows, [orders](../packages/backend/convex/fulfillment.ts) takes 100, and [purchasing](../packages/backend/convex/procurement.ts) takes 200.
- [Client pricing](../packages/backend/convex/clients.ts) already stores one wholesale unit price per client and SKU. It updates that row in place and does not record the proposed quote lifecycle or effective-date history.
- The [SKU schema](../packages/backend/convex/schema.ts) includes optional `weightOz`. The [ShipStation payload](../packages/backend/convex/shipstationSync.ts) sums known product weights into one package, falls back to one ounce when the total is missing, and sends no package dimensions. This is not a reliable customer-rate implementation.

The [older architecture](architecture-wms.md) and [model-fit notes](wms-model-fit.md) describe different stages of the design. Neither proves that the target workflow is implemented.

## Build sequence and acceptance gates

This session is complete when the confirmed workflow, source gaps, dashboard queues, unresolved policies, and independently verifiable build units are recorded. Runtime behavior remains unverified until the corresponding implementation work runs.

1. Protect the payment and fulfillment boundaries. Check authorization and trusted payment evidence. Gate procurement and all shipment paths, including scheduled sends and webhook reconciliation. Prove unpaid orders cannot purchase or ship. Cover delayed, duplicate, and out-of-order payment events.
2. Make warehouse stock authoritative. Design the migration from `qbOnHand`, reconcile existing balances and open orders, then switch allocation to free stock. Prove two concurrent orders cannot claim the same unit. Preserve reservations when correcting stock. Use the existing fulfillment verification skill when changing these paths.
3. Build purchase lists, receipt batches, costs, and allocation. Prove the unpaid shortage list cannot place purchases, preview writes nothing, posting adds quantities and cost records once, retries return the same result, and paid waiting orders receive reservations without duplicate purchases. A purchase order alone must not increase on-hand. Prove differing receipt costs and units remain distinct.
4. Add durable integration delivery and reconciliation. Commit warehouse changes and integration jobs together. Prove failures remain visible and retries do not duplicate remote effects. Handle ambiguous remote success through external references and provider-supported reconciliation. Finalize the QuickBooks edition, inventory mapping, and accounting transaction rules before implementing its adapter.
5. Build client quote requests and price agreements over cost history. Prove two clients can have different prices for the same SKU, expired or nonqualifying agreements do not apply, and later price changes do not alter accepted orders. Verify cost data cannot reach customer responses. Label incomplete contribution estimates.
6. Add shipping profiles, packing assumptions, and pre-payment rate quotes. Prove missing measurements route to a quote instead of a fake actual rate. Verify units, multiple quantities, multi-package shipments, and rate refresh after cart or address changes. Confirm rate shopping cannot buy labels or release unpaid orders.
7. Connect invoices, the selected payment provider, and tax services. Prove invoice issue alone cannot release work, and a confirmed payment releases work once. Validate tax and shipping totals against the accepted quote. Add explicit handling for refunds or payment failures after purchasing or dispatch. Verify contracted tax capabilities separately.
8. Build the dashboard queues over authoritative backend queries. Prove totals include records beyond the first page and every action obeys the backend gates. Drive a complete negotiated-price hybrid order through quote, payment, purchase, costed CSV receipt, shipping, and reconciliation in a safe test environment.

## Decisions still open

- Which QuickBooks edition and inventory setup does the business use?
- Which payment provider will support immediate payment and invoice payment?
- Do unpaid invoices reserve stock, and if so, for how long?
- Must mixed-stock orders wait for all products, or can customers receive partial shipments?
- Which vendor CSV columns, units, and receipt references are available?
- What vendor lead times should customers see, and what happens when a vendor cannot supply a listed product?
- Which products require lot, expiry, serial, or other traceability at receiving and shipping?
- What contribution target and below-target approval rule should staff use when negotiating?
- Which cost valuation method and inbound-charge allocation match the accounting setup?
- Do accepted quotes normally create recurring client prices or apply to one order, and what quantity and expiry terms apply?
- How should promotions interact with negotiated prices?
- Is manual shipping quotation acceptable while measurements are missing, or should checkout offer disclosed estimates under a defined shortfall policy?
- Which selling regions and client tax exemptions must the selected tax service support, and does its contract include filing and remittance?

These decisions do not block recording the operating plan. They do block treating its proposed policies as final implementation requirements.
