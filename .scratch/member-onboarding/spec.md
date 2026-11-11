# Member onboarding

Status: ready-for-agent

## Goal

A practice that finds Total Health Supply joins as a member for free. The marketing site's main call to action invites it to create an account. Right after sign-up, onboarding asks for the practice's details: name, license, address, phone, where it heard about THS, and the salesperson it already talked to. The answers create a client with a pending membership. The person then saves the products they know they want to the client, starting from anything they saved in the browser before signing up. When ready, they request pricing on those products, and staff negotiate prices in the WMS. Staff keep the salesperson list in the WMS, and the shop offers that list during onboarding.

## What exists

- `clients.membership` already allows `{ status: "pending"; requestedAt }`, but no code writes it, and no command approves or declines one.
- `clients.company` is rewritten by `refreshClient` from order history, so signup answers cannot live there.
- `linkEmail` and `approveUser` refuse a client without an approved membership. `shopperClientId` resolves a shopper's client from `linked` link rows (verified email only), then from order history.
- Shop product cards and the product page carry the SKU id as `_id` (`apps/web/lib/catalog/mappers.ts`).
- Shopper reads and writes use `shopperQuery`/`shopperMutation` and are registered in `packages/backend/access.ts`. Staff writes go in `WMS_COMMANDS` (`packages/backend/commands.ts`) as internal mutations with `actor`.
- The marketing hero (`apps/marketing/components/home/hero-section.tsx`) leads with "Browse catalog". `shopHref({ kind: "sign-up" })` already builds the shop sign-up URL.

## Language

Add to `GLOSSARY.md` and extend **Membership** and **Client user**.

- **Membership**: append "A client that joins on the shop starts pending until staff approve it."
- **Client user**: append "The person who creates a client during onboarding is linked to it at once."
- **Salesperson**: A member of the THS sales team, kept in the WMS. A joining client names the salesperson it already talked to, so later sales can be attributed. Staff archive a salesperson instead of deleting one, which keeps past attribution. _Avoid_: rep, agent.
- **Saved product**: A SKU a client user saved to the client as one they expect to buy. Before a person has a client, the products they save stay in that browser and move to the client during onboarding. _Avoid_: favorite, wishlist.
- **Price request**: A client's request for negotiated prices on its saved products. A client has at most one open price request. Staff close it once prices are set. _Avoid_: quote (the marketing quote form is an anonymous request).

## Data shape

```ts
// lib/clients.ts
export const referralSourceV = v.union(
  v.literal("search"), v.literal("social"), v.literal("colleague"),
  v.literal("salesperson"), v.literal("event"), v.literal("other"),
);

/** What the practice told us when it joined. Order history never rewrites it. */
export const clientSignupV = v.object({
  at: v.number(),
  email: v.string(),            // the joining person's verified email
  licenseNumber: v.string(),
  licenseState: v.string(),     // two-letter US state code
  phone: v.string(),
  address: companyAddressV,
  referral: v.object({ source: referralSourceV, detail: v.optional(v.string()) }),
  salespersonId: v.optional(v.id("salespeople")),
});

// clientUserLinkStatusV: `linked.via` gains v.literal("signup").

// schema.ts
clients: { ...; signup: v.optional(clientSignupV) }   // + .index("by_salesperson", ["signup.salespersonId"])

salespeople: defineTable({
  name: v.string(),
  email: v.optional(v.string()),
  active: v.boolean(),
}),

savedProducts: defineTable({
  clientId: v.id("clients"),
  skuId: v.id("skus"),
  savedAt: v.number(),
  savedBy: v.string(),          // email
})
  .index("by_client", ["clientId"])
  .index("by_client_sku", ["clientId", "skuId"]),

priceRequests: defineTable({
  clientId: v.id("clients"),
  requestedBy: v.string(),      // email
  requestedAt: v.number(),
  skuIds: v.array(v.id("skus")), // the client's saved products when it asked
  status: v.union(
    v.object({ kind: v.literal("open") }),
    v.object({ kind: v.literal("closed"), at: v.number(), by: v.string() }),
  ),
})
  .index("by_client", ["clientId"])
  .index("by_status", ["status.kind", "requestedAt"]),
```

The shop's browser store is one versioned `localStorage` key, `ths.savedProducts.v1`, holding `Array<{ skuId: string; slug: string; title: string; sku: string | null; imageUrl: string | null; savedAt: number }>`. Parse it at the boundary. A malformed value reads as empty.

## Rules

Pure rules go in `packages/backend/convex/lib/members.ts`, with no Convex context, and are unit tested.

- `parseSignup(input)`: trims every field. Practice name, license number, phone, and address lines are required. `licenseState` and the address `state` must be US state codes, and `postcode` must be a US ZIP. `referral.detail` is kept only for `other` and `event`, at most 200 characters. It returns the typed signup or a refusal naming the field.
- A joining client is always new. Its company key may match an existing client, but joining never attaches a person to an existing client, because that would hand a stranger that client's prices. Register the name in `clientCompanyNames` only when the key is free. The WMS shows "May be the same business as X" when the key is taken.
- `members.join` converges. When the shopper already has a client linked `via: "signup"`, it updates that client's name and `signup` instead of creating a second one. When the shopper already has any other client, it refuses with `already_member`.
- Saving and unsaving a product converge. Saving a SKU that is not an active THS listing is refused.
- `members.requestPrices` refuses when the client has no saved products. With an open request, it replaces `skuIds` and `requestedAt` with the current saved set. With none, it inserts one. Asking twice in a row changes nothing the second time.

## Backend functions

Shopper (`packages/backend/convex/members.ts`, registered as `"shopper"` in `access.ts`):

- `members:salespeople` returns the active salespeople as `{ _id, name }[]`, sorted by name.
- `members:status` returns `{ kind: "none" }` or `{ kind: "member"; client: { name; membership: "pending" | "approved" | "declined" }; signup: SignupAnswers | null; saved: Array<{ skuId; savedAt }>; priceRequest: null | { requestedAt; skuCount; status: "open" | "closed" } }`. `signup` holds the answers in the shape `join` takes, and is present only when this shopper's signup created the client, which is also what lets them edit it.
- `members:join` takes the signup fields, the salesperson id, and `savedSkuIds` from the browser. It requires a verified email and the THS customer row, which it creates through the same path as `commerce.ensureCustomer` when missing. It creates the client (`status: "active"`, `listsOtc: true`, `listsProviderOnly: false`, `hideSupplierIdentity: false`, `membership: { status: "pending", requestedAt }`, `signup`), links the email `{ kind: "linked", via: "signup", by: clerkUserId }`, and saves every `savedSkuIds` entry that is an active listing. Unknown or inactive SKUs are skipped, not refused. It returns `{ clientId, saved: number }`.
- `members:saveProduct` and `members:unsaveProduct` take `{ skuId }`.
- `members:requestPrices` takes `{}` and returns `{ skuCount }`.

Staff reads (registered as `"staff"`):

- `salespeople:list` returns every salesperson with `clientCount` (clients whose signup names them).
- `clients:detail` adds `signup` (with the salesperson's name), `possibleDuplicateOf: { _id; name } | null`, `saved` (SKU, title, saved at, saved by, current negotiated price if any), and `priceRequests` (open first, then the last five closed).
- `clients:directory` rows add `membership` as today (pending now appears) and `openPriceRequest: boolean`.

Staff commands (`WMS_COMMANDS`):

- `salesperson.save` maps to `internal.salespeople.save` with `{ actor, salespersonId?: Id, name, email? }`. The name is required, and the email is trimmed and lowercased when present.
- `salesperson.setActive` maps to `internal.salespeople.setActive` with `{ actor, salespersonId, active }`.
- `client.decideMembership` maps to `internal.clients.decideMembership` with `{ actor, clientId, decision: "approve" | "decline" }`. Approving writes `{ status: "approved", approvedAt, basis: "staff" }`. It refuses a client with no membership, and the same decision twice is a no-op.
- `client.closePriceRequest` maps to `internal.clients.closePriceRequest` with `{ actor, requestId }`. It is a no-op when the request is already closed.

## Shop (`apps/web`)

- **Save button.** A save toggle (bookmark icon, label "Save" / "Saved") on `ProductCard` and the product page. A signed-out shopper, or a signed-in one with no client, saves to the browser store. A member saves through `members.saveProduct`. One `SavedProductsProvider` in the site layout decides which store applies and exposes `isSaved(skuId)` and `toggle(product)`. Saving while signed out shows a quiet hint: "Saved on this device. Become a member to keep it."
- **Sign-up.** `<SignUp forceRedirectUrl="/welcome" />`. Add `/welcome(.*)` to the protected routes in `proxy.ts`.
- **Onboarding (`/welcome`).** Three steps, derived from `members.status` rather than stored flags.
  1. `/welcome`: the practice form. Already a member goes to `/welcome/products`, unless `signup` is present and they followed an "Edit practice details" link. On submit it calls `members.join` with the browser's saved SKU ids, then clears the browser store.
  2. `/welcome/products`: saved products, with a search box to add more (reuse `/api/search`) and a remove control on each. It shows what came from the browser. "Continue" goes to step 3.
  3. `/welcome/pricing`: "Request pricing on N products" calls `members.requestPrices`. "Not now" goes to `/account`. With no saved products, it explains that pricing needs at least one and links back to step 2.
  Each step shows a three-part progress indicator. Steps 2 and 3 redirect to `/welcome` when there is no client.
- **Account.** A "Practice" page at `/account/practice`: membership status, saved products with remove controls, the price request state, and a "Request pricing" button. Add it to `AccountNav`. When the shopper has no client, the page points to `/welcome`.

## WMS (`apps/wms`)

- **Settings, then Salespeople** (`/settings/salespeople`): a table of name, email, clients attributed, and active. It has an add row, inline edit, and archive or restore. Link it from `/settings`.
- **Client page**: a "Joined on the shop" panel for signup answers (license, address, phone, referral, salesperson) and the possible-duplicate notice. Approve and decline membership controls appear while it is pending. Add a "Saved products" panel and a "Price requests" panel that lists the requested SKUs with their current negotiated price and a "Mark priced" action.
- **Client directory**: show pending memberships and an open-price-request marker. Add a filter for "Needs attention", meaning pending membership or an open price request.

## Marketing (`apps/marketing`)

- The hero's primary button becomes "Become a member" linking to `shopHref({ kind: "sign-up" })`, with the line "Free for practices. Save the products you buy and request your pricing." under the buttons. "Browse catalog" becomes the secondary button. "Shop by category" and "Shop by practice" stay as they are.
- The header and mobile nav label "Create account" becomes "Become a member".

## Verification

- Backend: convex-test coverage for join (creates, converges, refuses a second client, never joins a key-matched existing client), save and unsave convergence, the price request upsert, membership decisions, salespeople commands, and the access registry test. Use the pure-rule unit tests for `parseSignup`.
- Shop: typecheck, lint, and a browser pass over signed-out save, sign-up redirect, the three onboarding steps, and the account Practice page. Signed-in Convex calls need the dev deployment with matching Clerk keys. See the memory note on local `/checkout`.
- WMS: typecheck, lint, and a browser pass over the salespeople page and a pending client against the dev deployment.
- Marketing: typecheck, lint, and a screenshot of the hero.

## Rollout

Merging a WMS or shop PR deploys its UI through Vercel, but the backend deploy is manual. Deploy the backend to prod, with operator approval, before merging any UI PR that calls these functions.

## Out of scope

Email or Slack notifications to staff on a new member or price request. Merging duplicate clients. Gating provider-only SKUs on the license. Charging negotiated prices at checkout. Attribution reporting beyond the per-salesperson client count.
