# Editable negotiated prices, product cost, and the shopper price read

Status: ready-for-agent

## Goal

Staff open a client in the WMS and correct the negotiated prices that were inferred from WooCommerce order history. They can set a price, send a SKU back to retail, restore the inferred price, add a product by SKU or name, and record what THS pays for each product to see profit per line. The new THS storefront gets one shopper read that returns the signed-in client's prices, so it can show and later charge them.

## What exists

- `clientPrices` already has a `staff` basis, and `planPrices` (`packages/backend/convex/lib/clients.ts`) never touches a staff row. No mutation writes one yet.
- `refreshClient` (`packages/backend/convex/clients.ts`) re-derives `order_history` rows from the client's sale lines. It converges.
- Staff writes go through `WMS_COMMANDS` (`packages/backend/commands.ts`) and `/wms/command`. The WMS calls them with `useCommand().run(name, args)`.
- Public product reads already exist in `storefronts.ts` (`catalogPage`, `getListingBySlug`, `getListingsByIds`, `search`). Listings are one per SKU. There are no variations.
- `apps/wms/components/sku-picker.tsx` is a combobox that searches by SKU and by name.
- `receiptLines.unitCost` is the cost of one delivery. No per-product cost exists.

## Language

Add to `GLOSSARY.md`, and extend **Negotiated price**:

- **Negotiated price**: append "Staff can also send a SKU back to retail for a client. Order history does not bring the old price back until staff restore it."
- **Cost**: What THS pays for one unit of a SKU, as staff last set it. A receipt line records the cost of one delivery instead. _Avoid_: wholesale price, unit cost (alone).
- **Profit**: A negotiated price minus the cost. _Avoid_: margin (use "margin" only for profit as a percent of the price).

## Data shape

### `clientPrices` becomes a union table

Existing rows match the first variant, so the deploy widens the schema and needs no migration.

```ts
clientPrices: defineTable(
  v.union(
    // A negotiated price, inferred from order history or set by staff.
    v.object({ clientId, skuId, unitPrice: v.number(), basis: clientPriceBasisV }),
    // Staff decided this client pays retail for this SKU. History never re-adds a price.
    v.object({ clientId, skuId, basis: v.object({ kind: v.literal("retail"), setAt: v.number() }) }),
  ),
)
  .index("by_client", ["clientId"])
  .index("by_client_sku", ["clientId", "skuId"]);
```

`lib/clients.ts` owns one parse function from a row to the domain union. Every reader goes through it instead of checking `"unitPrice" in row`.

```ts
export type ClientPriceTerms =
  | { kind: "order_history"; unitPrice: number; orderId; orderedAt; retailPrice }
  | { kind: "staff"; unitPrice: number; setAt: number }
  | { kind: "retail"; setAt: number };
export function termsOf(row: Doc<"clientPrices">): ClientPriceTerms;
```

`planPrices` treats `staff` and `retail` alike. Both are staff decisions, and history never touches or shadows them.

### `skus.cost`

```ts
skus: { ...; cost: v.optional(v.number()) } // what THS pays per unit; absent is unknown, zero is a known free unit
```

No public or shopper read may return it. The Woo product sync and the product import must keep it. Check whether either uses `replace` on `skus`.

## Commands

Both go in `WMS_COMMANDS` as internal mutations with `actor: actorV`.

`client.setPrice` maps to `internal.clients.setPrice`.

```ts
args: {
  actor, clientId: v.id("clients"), skuId: v.id("skus"),
  price: v.union(
    v.object({ kind: v.literal("staff"), unitPrice: v.number() }),
    v.object({ kind: v.literal("retail") }),
    v.object({ kind: v.literal("order_history") }), // drop the staff decision and re-derive
  ),
}
```

- The client must exist and have a membership. The SKU must exist. A staff `unitPrice` must be finite and at least zero, and it is stored rounded to cents.
- `staff` and `retail` upsert the single row for the client and SKU. Writing the same price twice changes nothing, `setAt` included.
- `order_history` deletes a `staff` or `retail` row, then calls `refreshClient(ctx, clientId)` in the same transaction, so an inferred price returns at once when history supports one.
- Every case converges. Running it twice leaves the same rows.

`product.setCost` maps to `internal.skus.setCost`. Its args are `{ actor, skuId, cost: v.union(v.number(), v.null()) }`, where null clears the cost. Same validation and rounding. A same-value write is a no-op.

## Reads

### `clients.detail` (staff), each price row

- `terms`: the parsed `ClientPriceTerms`.
- `unitPrice`: number, or null for `retail`.
- `retailPrice` and `percentBelowRetail`, as today.
- `cost`: number or null.
- `profit` and `marginPercent`: null when the price or the cost is unknown. For a `retail` row, use the retail price.
- `inferred`: the price order history would set now, as `{ unitPrice, orderId, orderNumber, orderedAt } | null`. Compute it from `historyPrices(lines, retail)`, which the detail read can already reach. This lets staff see what a staff price replaced.
- `orderNumber`, as today.

`clients.directory`'s `negotiatedPrices` counts only rows with a price. It excludes `retail` rows.

### `commerce.negotiatedPrices` (shopper)

```ts
export const negotiatedPrices = shopperQuery({
  args: {},
  returns: v.union(v.null(), v.object({
    client: v.object({ name: v.string() }),
    prices: v.array(v.object({ skuId: v.id("skus"), unitPrice: v.number(), retailPrice: v.number() })),
  })),
});
```

- The shopper is the THS `storefrontCustomers` row for the token's Clerk user. Its `clientId` names the client. It returns null when there is no customer, no client, or no approved membership.
- It returns one entry per `order_history` or `staff` row whose SKU has an active THS listing, and only where the negotiated price is below that listing's `retailPrice`. The shopper pays the lower of the two. Put this rule in `lib/clients.ts` as a pure function.
- It never returns cost.
- The storefront reads products with the existing `getListingsByIds(skuIds)`. No new product read is needed.

Register it in `packages/backend/access.ts` as `"shopper"`. Extend the access test that no public or shopper read returns `cost`.

## WMS: the prices grid

Rework `PricesTab` in `apps/wms/app/(portal)/clients/[id]/page.tsx`. Follow `DESIGN.md` and the existing components in `components/ui.tsx` and `components/panels.tsx`.

The read view has these columns: Product, Price, Retail, Below retail, Cost, Profit (with margin), and Source. Source reads "Inferred from #1234 · Mar 3, 2026" for history, "Set by staff · date" for staff, and "Retail · set by staff" for retail. Inferred prices must look provisional, not settled.

Edit mode starts from an "Edit prices" toggle.

- The Price and Cost cells become inputs. Enter or blur commits. Enter moves down a row. Tab moves right. Escape reverts the cell. Each cell shows saving, saved, or error state inline. A commit is one command, and the reactive query brings the new value back.
- The Cost column says the cost applies to this product for every client.
- A last row holds the `SkuPicker`. Picking a SKU that already has a row focuses that row's price cell. Otherwise it adds a draft row with the price cell focused. Committing a price creates the staff price. An empty or escaped draft disappears.
- Each row has two actions. "Charge retail" sends `retail`. "Restore inferred" sends `order_history` and shows only on `staff` and `retail` rows.
- Edit mode shows every row with no paging. A client has at most about 150.
- A staff price that differs from `inferred` shows the inferred price quietly beside it.

## Out of scope

- Charging negotiated prices at checkout. `apps/web/lib/cart/checkout.ts` prices carts from public reads. Wiring `negotiatedPrices` into it is the next step.
- Linking a first-time Clerk sign-in to an existing Woo customer. `ensureCustomer` finds customers only by Clerk user id, so a returning Woo client user gets a new row with no `clientId`, and `negotiatedPrices` returns null for them. Safe linking needs a verified email claim in the Clerk `convex` JWT template.
- Price change history and who set each price.
- Defaulting cost from the latest receipt line.
