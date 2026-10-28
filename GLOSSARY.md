# Total Health Supply

The warehouse sells medical supplies to client storefronts and fulfills their orders. The THS storefront is one of those clients.

## Language

**SKU**:
A product the warehouse can buy, stock, and ship. Adding a product creates a SKU. Removing a product archives it.
_Avoid_: item

**Listed**:
A SKU shown for sale on a storefront. A listed SKU is shown as in stock.
_Avoid_: available, in stock

**Actual on-hand**:
The quantity of a SKU the warehouse has on hand.
_Avoid_: QuickBooks quantity, listed quantity, warehouse count

**Reserved**:
The part of actual on-hand claimed by fulfillment orders.
_Avoid_: free, procurement task

**Free**:
The part of actual on-hand with no claim from a fulfillment order.
_Avoid_: available, in stock, listed

**Receipt**:
Incoming quantities recorded against actual on-hand.
_Avoid_: purchase order

**Manual change**:
An admin's correction of actual on-hand. Reserved stays as it is, and actual on-hand cannot be set below reserved.
_Avoid_: receipt

**Fulfillment order**:
The warehouse order an admin picks, ships, and buys for. Orders from the THS storefront are these.
_Avoid_: storefront order, web order

**Storefront order**:
The shopper's order on a storefront, including payment.
_Avoid_: fulfillment order

**Procurement task**:
The unmet quantity of one SKU on one fulfillment order.
_Avoid_: purchase order

**Purchase order**:
A document an admin generates for the unmet lines of one fulfillment order. It does not receive stock.
_Avoid_: procurement task
