# Clients from WooCommerce order history

Status: ready-for-human

## Goal

Staff open `/clients` in the WMS and see every business THS has sold to. Each one has its company data, the people who order for it, its orders, the products it buys, and the prices it was charged below retail. The client list is built from the WooCommerce orders already synced into `storefrontOrders`, and every client built this way starts with an approved membership, because THS has already done business with them.

## What the prod data says

Read from a prod snapshot on 2026-11-10 (972 Woo orders, 3,394 order lines).

- 833 orders carry a billing company, across 211 distinct company strings. 139 orders have no company. Those buyers are individuals and do not become clients.
- `jeremy.janke@totalhealth.supply` placed orders for 32 different companies. A staff login is never a client user. Group orders by billing company, not by customer.
- Some businesses appear under several company strings: Dermfx has 7 and Rume Health has 6. They become separate clients for now. Merging clients is a follow-up, so company names live in their own table.
- 1,403 client and SKU pairs. 811 have a latest paid price below the current retail price. Only 98 pairs ever changed price. 109 lines have a zero price, which marks free goods rather than a negotiated price.
- We have no retail price history. A latest paid price below today's retail is either a negotiated price or a retail increase since that order. Each derived price keeps its source order and date so staff can tell the two apart.

## Language

Replace the glossary's opening line and add these terms to `GLOSSARY.md`.

Opening line: "The warehouse sells medical supplies to clients. Most clients buy on the THS storefront. Some run their own storefront, and the THS storefront is one of those."

- **Client**: A business Total Health Supply sells to. A client buys on the THS storefront under a membership, runs its own storefront, or both. _Avoid_: customer, account, practice.
- **Membership**: A client's free, staff-approved standing to buy on the THS storefront at its negotiated prices. A client found in WooCommerce order history starts approved. _Avoid_: plan, subscription.
- **Client user**: A storefront customer who orders for a client. Staff who place an order for a client are not its users. _Avoid_: contact, member.
- **Negotiated price**: The unit price a client pays for one SKU. From order history, it is the client's latest paid price when that price is below the current THS retail price. A staff-set price replaces it, and order history never overwrites a staff-set price. _Avoid_: wholesale price, discount.
- **Wholesale price**: (keep the existing meaning) What the warehouse bills a client that runs its own storefront for one SKU. It is never shown to shoppers.

## Data shape

Extend the existing `clients` table instead of adding a second "client" concept. The one prod row (THS, the storefront operator) has no membership and stays as it is.

```ts
// clients: new optional fields
membership?:
  | { status: "approved"; approvedAt: number; basis: "order_history" | "staff" }
  | { status: "pending"; requestedAt: number }
  | { status: "declined"; declinedAt: number };
company?: {               // snapshot of the latest sale order's billing
  phone?: string;
  email?: string;
  address?: { address1; address2?; city; state; postcode; country };
};
orderStats?: { orderCount: number; totalSpent: number; firstOrderAt: number; lastOrderAt: number };
// Woo-derived clients write the operator fields as listsOtc: true,
// listsProviderOnly: false, hideSupplierIdentity: false, status: "active".

// new table: every billing company string that resolves to a client
clientCompanyNames: { key: string; name: string; clientId: Id<"clients"> }
  .index("by_key", ["key"]).index("by_client", ["clientId"])

// new table: negotiated prices
clientPrices: {
  clientId: Id<"clients">;
  skuId: Id<"skus">;
  unitPrice: number;
  basis:
    | { kind: "order_history"; orderId: Id<"storefrontOrders">; orderedAt: number; retailPrice: number }
    | { kind: "staff"; setAt: number };
}.index("by_client", ["clientId"]).index("by_client_sku", ["clientId", "skuId"])

// storefrontOrders.clientId?: Id<"clients">   .index("by_client_created", ["clientId", "createdAt"])
// storefrontCustomers.clientId?: Id<"clients"> .index("by_client", ["clientId"])
```

Read-time, not stored: contacts (distinct billing name, email, phone across the client's orders), ship-to locations (distinct shipping addresses), and products bought (per SKU: orders, units, last price, last ordered). One client has at most about 100 orders, so these derive cheaply on read.

## Rules

All rules live in one pure module, `packages/backend/convex/lib/clients.ts`, with no Convex context, so the mutations and the snapshot check share them.

- `companyKey(name)`: lowercase, then drop a trailing legal-suffix word (`llc`, `inc`, `pllc`, `pc`, `ltd`, `corp`) only when it is its own word, then drop everything that is not `a-z0-9`. An empty result means no company.
- `isStaffEmail(email)`: the domain is `totalhealth.supply`.
- A client is created only from an order that counts as a sale (`countsAsSale` in `lib/orderStatus.ts`). An order of any status joins an existing client with the same key.
- A customer becomes a client user from their latest company order, unless they are staff.
- Negotiated price from history, per client and SKU: take the latest line on a sale order with `unitPrice > 0`. The comparison retail is the THS listing `retailPrice`, falling back to `skus.wooRetailPrice`. Below retail writes or updates an `order_history` price. At or above retail, or no retail known, removes an existing `order_history` price. A `staff` price is never touched.
- `refreshClient(clientId)` recomputes `company`, `orderStats`, users, and `order_history` prices from the client's current orders. It must converge: running it twice changes nothing the second time.

## Where it runs

- WooCommerce order sync (`wooOrders.ts` `applyOrders`): after upserting orders, assign each order's client, then schedule a refresh of every client the page touched. The refresh runs in its own transaction, so a failed refresh never fails the order sync. New companies keep arriving through Woo until the new storefront replaces it.
- Backfill: an internal mutation, paged like `migrations.ts`, that assigns every existing Woo order and refreshes each client. Dry run by default. Running it on prod needs the operator's approval.

## WMS

Rework `apps/wms/app/(portal)/clients`.

- `/clients`: searchable table of clients with membership, users, orders, total spent, last order, and negotiated price count. Clients that run a storefront show that instead of a membership.
- `/clients/[id]`: company (name, address, phone, email, company names seen), membership, users, contacts, ship-to locations, negotiated prices (SKU, title, price, retail, percent below retail, source order and date), products bought, and orders linking to the existing Woo order page.
- A client that runs a storefront keeps the existing wholesale price list and form on its detail page.

All new reads are staff-only and registered with the access class test.

## Out of scope

Merging clients, the storefront applying negotiated prices at checkout, membership applications, and moving the storefront operator fields off `clients`.
