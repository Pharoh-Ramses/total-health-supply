# Total Health Supply

The warehouse sells medical supplies to clients. Most clients buy on the THS storefront. Some run their own storefront, and the THS storefront is one of those.

## Language

**Product**:
A grouped parent record that combines one or more variant SKUs into one shoppable listing.
_Avoid_: SKU, item

**SKU**:
A single sellable variant that the warehouse buys, stocks, and ships under a product. Archiving a SKU keeps existing orders' reserved units and procurement tasks.
_Avoid_: item, parent product

**SKU class**:
Who a SKU may be sold to. **OTC** ("OTC") sells to anyone. **Provider only** ("Provider only") sells only where the client is approved for it, never on a consumer marketplace. **Restricted** ("Restricted: controlled, compounded, or peptide") covers controlled, compounded, and peptide products, and no storefront lists it. **Unclassified** ("Unclassified") stays in the warehouse catalog until staff classify it. A product takes the strictest class among its active SKUs, from restricted down to OTC.
_Avoid_: Rx flag

**Listed**:
A SKU shown for sale on a storefront. A SKU is listed when the storefront's client is offered it and its listing has a retail price above zero. Staff do not publish products one at a time. A listed SKU is shown as in stock.
_Avoid_: available, in stock, published

**Actual on-hand**:
The quantity of a SKU the warehouse has on hand. QuickBooks is updated from it after each change, and a failed update leaves this quantity in place.
_Avoid_: QuickBooks quantity, listed quantity, warehouse count

**Reserved**:
The part of actual on-hand claimed by fulfillment orders. When reserved units leave, whether they were the ship quantity or received for that order, actual on-hand and reserved decrease together, and free stays the same.
_Avoid_: free, procurement task

**Free**:
The part of actual on-hand with no claim from a fulfillment order.
_Avoid_: available, in stock, listed

**Receipt**:
Incoming quantities recorded against actual on-hand. A receipt reserves units to a paid or Net 30 fulfillment order's unmet quantity, and it leaves units free when an ordinary pay-later order's procure quantity is still unpaid.
_Avoid_: purchase order

**Manual change**:
An admin's correction of actual on-hand. Reserved stays as it is, and actual on-hand cannot be set below reserved.
_Avoid_: receipt

**Fulfillment order**:
The warehouse order an admin picks, ships, and buys for. Orders from the THS storefront are these.
_Avoid_: storefront order, web order

**Pay later**:
An accepted fulfillment order that reserves its ship quantity before payment and holds that reservation until shipment or an admin cancellation. When it is paid, free is reserved against the waiting procure quantity, only the uncovered part becomes a procurement task, and the ShipStation send may go.
_Avoid_: expiry

**Paid**:
A fulfillment order whose payment has settled. A payment that has only been started is not paid.
_Avoid_: initiated

**Failed payment**:
A settled payment that later fails, returning the order to unpaid, releasing only the quantity reserved at settle, and cancelling any procurement task not yet on a purchase order. A shipment or purchase order already sent cannot be undone, and the order is then flagged for an admin to follow up with the customer.
_Avoid_: cancellation

**Ship quantity**:
The part of one fulfillment order line reserved from free, at acceptance and again at payment if free can cover waiting procure quantity. When it leaves, actual on-hand and reserved decrease together while free stays the same.
_Avoid_: procure quantity

**Procure quantity**:
The part of one fulfillment order line not reserved from free. Once the order is paid, only what free still does not cover becomes a procurement task.
_Avoid_: ship quantity

**Cancellation**:
Ending a fulfillment order before its reserved quantity ships. That quantity returns to free, any remaining procure quantity ends, and actual on-hand stays the same.
_Avoid_: shipment

**Storefront order**:
The shopper's order on a storefront, including payment.
_Avoid_: fulfillment order

**Procurement task**:
The procure quantity of one SKU on one paid or Net 30 fulfillment order.
_Avoid_: purchase order, ship quantity

**Purchase order**:
A document an admin generates for the procurement tasks of one fulfillment order. It does not receive stock.
_Avoid_: procurement task

**Staff**:
A signed-in member of the WMS admin organization. Only staff read warehouse data, orders, and accounting state, and only staff change merchandising.
_Avoid_: admin user, signed-in user

**Shopper**:
A signed-in customer of a storefront. A shopper reads only their own customer record, their storefront orders, and their client's negotiated prices.
_Avoid_: customer account, user

**Client**:
A business Total Health Supply sells to. A client buys on the THS storefront under a membership, runs its own storefront, or both.
_Avoid_: customer, account, practice

**Membership**:
A client's free, staff-approved standing to buy on the THS storefront at its negotiated prices. A client found in WooCommerce order history starts approved. A client that joins on the shop starts pending until staff approve it.
_Avoid_: plan, subscription

**Rx approval**:
A client's standing to order provider-only SKUs for delivery to one state. It is derived from a license that staff verified with that state's board, so it ends on the license's expiry date or when staff revoke it. A client user requests it when joining or from the shop's membership page, and staff can enter a license they collected by phone or email. A client that bought Rx in WooCommerce but has no license on file is **License needed** until staff add one.
_Avoid_: Rx flag, prescription membership

**Eligibility record**:
What a storefront order keeps of why checkout let it through, as it stood when the order was placed: the payment method, the ship-to state, each line's SKU class, and the license behind the Rx approval when a line is provider only. It is a copy, so a later change to the license or a SKU class leaves it as it was. Card, invoice, Net 30 terms, and automatic reorder checkouts keep one. Orders placed before it was kept have none.
_Avoid_: approval log, Rx flag

**Net 30**:
Staff-approved payment terms that let an approved client place an order now, ship before payment arrives, and pay the issued invoice by bank transfer within its net days (default 30 days) up to the client's credit limit (default $5,000 for testing, configured in `packages/backend/convex/lib/terms.ts`). Any past-due unpaid Net 30 invoice or order exceeding the remaining credit limit pauses new Net 30 orders until settled or adjusted. Provider-only lines still require Rx approval for the ship-to state.
_Avoid_: credit card, pay-on-receipt invoice

**Client user**:
A storefront customer who orders for a client. A person can order for several clients. Staff link one by invite or by approving a request from a shopper whose email domain matches the client, and staff can remove one. A client user can also invite someone to an approved client, and can remove only the people they invited. A staff decision outranks order history. Staff who place an order for a client are not its users. The person who creates a client during onboarding is linked to it at once.
_Avoid_: contact, member

**User**:
A person with a customer record on the THS storefront. A user may have signed in to the shop, bought, both, or neither. A user can be a client user of several clients.
_Avoid_: account, member

**Salesperson**:
A member of the THS sales team, kept in the WMS. A joining client names the salesperson it already talked to, so later sales can be attributed. Staff archive a salesperson instead of deleting one, which keeps past attribution.
_Avoid_: rep, agent

**Saved product**:
A SKU a client user saved to the client as one they expect to buy. Before a person has a client, the products they save stay in that browser and move to the client during onboarding.
_Avoid_: favorite, wishlist

**Price request**:
A client's request for negotiated prices on its saved products. A client has at most one open price request. Staff close it once prices are set.
_Avoid_: quote (the marketing quote form is an anonymous request)

**Negotiated price**:
The unit price a client pays for one SKU. From order history, it is the client's latest paid price when that price is below the current THS retail price. A staff-set price replaces it, and order history never overwrites a staff-set price. Staff can also send a SKU back to retail for a client. Order history does not bring the old price back until staff restore it.
_Avoid_: wholesale price, discount

**Cost**:
What THS pays for one unit of a SKU, as staff last set it. A receipt line records the cost of one delivery instead.
_Avoid_: wholesale price, unit cost (alone)

**Profit**:
A negotiated price minus the cost.
_Avoid_: margin (use "margin" only for profit as a percent of the price)

**Wholesale price**:
What the warehouse bills a client that runs its own storefront for one SKU. It is never shown to shoppers.

**Storefront API key**:
A scoped credential that lets an external storefront read its offered catalog, submit orders, and check fulfillment status.
_Avoid_: bearer token, admin secret
