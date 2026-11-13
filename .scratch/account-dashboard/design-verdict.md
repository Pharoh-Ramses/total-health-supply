# Account dashboard design verdict

Independent cross-judge. Sol and Grok writing only. No production edits. Scores are 1–5. Supported workflow and automatic purchasing must both be at least 4 before a candidate can be the base.

## Scores

| Criterion | Sol | Grok | Parent |
| --- | --- | --- | --- |
| Task hierarchy | 5 | 3 | 5 / 3 |
| Supported workflow | 4 | 4 | 4 / 4 |
| Product management | 5 | 4 | 5 / 4 |
| Responsive accessibility | 4 | 3 | 4 / 3 |
| Maintainability | 4 | 3 | 5 / 3 |
| Automatic purchasing | 4 | 3 | 4 / 3 |

Sol 26, Grok 20. Parent had Sol 27. The one score change is Sol maintainability: 4, not 5. The usage sketch passes `patterns` into the overview. The only implementation of that list, `getBuyAgainPatternsForCustomer`, pages every `account.orders` result at 100 and then calls `account.order` for each row. That is the forbidden history walk. The rest of the Sol scores stand.

Grok does not pass the gate. Hierarchy puts a “not running” banner and eight equal masthead links ahead of the work. Maintainability adds `Desk`, `ProductRow`, and `OrderSheet`, a second copy of the portal and price unions, and tells pages not to use the generated account types. Automatic purchasing stops at 3: the first slice mounts a setup form that cannot submit, and the runner contract is not the recurring contract (no quote fingerprint, charge through `checkout.accept`, idempotency key of instruction id plus `nextRunOn`, no unknown-payment hold).

Sol passes both gate criteria and is the right visual base.

## Chosen shape

Agree with the parent graft.

- Use the Sol workbench: persistent Purchasing, then Company, then Personal. Overview leads with recent orders and the pricing queue. Settings stay on their current routes (`practice`, `team`, `addresses`, `payments`, `settings`).
- Overview reads stay the ones already on `app/(site)/account/page.tsx`: cached portal, `account.orders` with `numItems: 5`, `account.catalog`, and `account.team`. The orders list keeps its own cursor page of 15. Do not load a shared desk on every account route.
- Products is one catalog collection. Remove the second saved-product block. `products/page.tsx` already renders the catalog table and then `SavedProductsEditor` from `getSavedProductItems`. Keep search-to-save if it is extracted. Keep `RequestPricing`, save, and remove on the existing actions. Price status stays the `negotiated | requested | none` union.
- Counts are catalog filters only: saved, negotiated, and in review (`requested` / `none`). Link a count only after that filter exists. Team length may sit in the quiet company footer because `account.team` is already one bounded read. No company spend, in-flight total, or delivery date.
- Order detail maps `account.order.tracking` once through `trackingUrlFor` into `PortalShipment`, then renders `ShipmentTracking`. Reorder and invoice stay. No carrier timeline.
- Auto-reorders is `/account/auto-reorders` only after the recurring contract is the page’s API. No nav item and no overview date before that. No charge without the recurring consent and execution configuration.
- Reject Grok’s loader and type layer. Keep API-derived account types.
- Keep `(site)/layout.tsx` providers where they are. Do not move account onto a new root layout.

## Objections

These are constraints on that graft, not a third design.

1. Drop Buy again from the overview and from the products page. Order summaries have item count and total only, no line ids, so those cards cannot be filled from the bounded page. Manual reorder stays on `/account/orders/[id]` via the existing reorder actions. Do not show `medianDaysBetween` copy. The Sol preview’s “Usually every 28 days” row is out.

2. Do not ship either mock’s schedule. Sol’s overview “Active · sample schedule,” next processing date, and confirm dialog are fictional. Grok’s disabled setup form and stamped attention rows are a pretend feature. The recurring contract in `recurring-design.md` is the API: owner card, quote fingerprint, pause, cancel, attention, and no charge on an unknown payment. Sol’s “company-owned” schedule wording does not replace that. Grok’s one-time `checkout.accept` runner does not replace it.

3. One route. The dashboard name is `/account/auto-reorders`. `recurring-design.md` names `account/routine-purchases/page.tsx`. Use the dashboard path for that page. Do not add both.

4. Tracking is already split. `mapPortalOrderDetail` sets `shipments` to `[]` and nulls the summary tracking fields. The detail page also calls `getAccountOrder` again and prints `tracking` as plain text, including “Awaiting tracking number,” while `ShipmentTracking` never receives rows. Replace that pair with the single mapping. If `number` is null, there is no tracking URL and no invented milestone. `getOrderForCustomer` already loads the account order, so the page does not need a second fetch.

5. Do not expand an order’s lines on the overview. One selected `account.order` is not the history walk, and it still pulls detail into the summary. Tracking stays on the detail route.

## Footer

Prefer the small pathname wrapper. Keeping the full footer is acceptable only for the first shell pass, not as the end state.

`SiteFooter` is the large promotional block: four columns, nine practice links, support, hours, address, and social, under every account page. `SiteHeader` is already a client component, but a `usePathname` check there does not render the footer. The footer is a sibling in `app/(site)/layout.tsx`.

The wrapper is a presentation check on the existing site layout: on `/account`, keep the header (shop, cart, theme, personal sign-in) and hide or collapse `SiteFooter`. Account shell does not draw a second logo bar. Do not move `ClerkProvider`, theme, cart, or saved-products providers, and do not pull account out of the site layout to escape the footer.
