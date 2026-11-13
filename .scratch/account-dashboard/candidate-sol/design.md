# Purchasing workbench

## Problem

Clients need to manage purchasing for a company. The current account routes already have company authorization and working pricing, order, team and cart actions. The interface gives these tasks and personal settings equal priority. The user clarified that routine purchases must automatically charge and ship, so recurring purchases are a real implementation requirement rather than history-only suggestions. The proposal makes the company workspace persistent, uses one product list, and puts the next purchasing action beside its evidence.

## Usage

The overview answers what the client can do today. A primary column shows recent orders with a clear View order action. A secondary column shows the actual pricing-request state. Below, repeat products can be added to the cart using existing purchase IDs. A fixed company navigation separates Purchasing, Company and Personal settings. No switching organization control appears because the portal returns one selected company.

Three consuming call sites retain server ownership.

```tsx
// Overview server page. Fetch the existing bounded first page and catalog in parallel.
<PortalFrame title="Purchasing overview" description="Orders, supplies and pricing for your practice.">
  <DashboardOverview orders={orders.page} catalog={catalog} patterns={patterns} />
</PortalFrame>

// Product page. One catalog collection carries saved, requested and negotiated rows.
<ProductWorkspace catalog={catalog} />

// Order detail. Map authoritative tracking once, then reuse the existing tracking component.
<ShipmentTracking shipments={order.shipments} />
```

The first call site should initially use page-local JSX rather than introduce DashboardOverview as a one-caller wrapper. It describes the composition, not a new mandatory module.

## Shape

```ts
// lib/commerce/account-navigation.ts
// Literal route metadata owns grouping, labels and active-route matching.
type NavigationSection = "purchasing" | "company" | "personal";
type AccountDestination = {
  href: string;
  label: string;
  exact: boolean;
  section: NavigationSection;
  icon: "overview" | "products" | "orders" | "practice" | "team" | "address" | "card" | "profile";
};

// Derive these from the authoritative API, rather than duplicating domain fields.
type ProductWorkspaceProps = { catalog: AccountCatalog };
type WorkspaceFilter = "all" | "negotiated" | "requested" | "unpriced";
function ProductWorkspace(props: ProductWorkspaceProps): React.ReactNode {
  throw new Error("not implemented");
}
// Local state owns search and current filter. catalog.rows remains the only product source.
// Save/remove use existing server actions and router.refresh. Price status is never optimistic.

// Existing portal union owns company availability. Pass its narrow company branch through shell props.
type WorkspaceCompany = Extract<AccountPortal, { kind: "client" }>;
function AccountShell(props: {
  title: string;
  description?: string;
  company?: WorkspaceCompany;
  children: React.ReactNode;
}): React.ReactNode {
  throw new Error("not implemented");
}
```

The shell needs presentation facts only. Prefer `company?: { name: string; membership: Membership }` derived using `Pick` if passing the full portal branch would expose person/practice data unnecessarily. Existing non-company pages can retain the same shell with a minimal cached portal read at their server boundary. Do not move shopper queries into client components.

Module ownership stays shallow.

| Module | Ownership |
| --- | --- |
| `account-navigation.ts`, `account-nav.tsx` | One route registry, grouped navigation, icon rendering and active destination. |
| `account-shell.tsx`, `portal-frame.tsx` | Responsive workspace boundary, company identity and account availability states. |
| `account/page.tsx` | Server data composition, recent activity and next purchasing actions. |
| `account/products/page.tsx`, new `components/account/product-workspace.tsx` | One catalog collection with filters, search-to-save, pricing state and remove controls. Reuse save/search helpers where they truly have multiple callers. |
| `portal-orders.tsx`, orders pages | Human-readable status, clear order reference/date/purchaser/amount columns and detail links. |
| `queries.ts` existing detail mapper | Convert valid authoritative tracking entries into `PortalShipment[]`. Use existing carrier URL helper. Do not infer delivery or combine status with live carrier events. |
| `buy-again-patterns-list.tsx` | Product reorder actions, last purchase, typical quantity and observed cadence. |

The data structure remains a catalog union and paginated order summaries. There is no aggregate stats API or new cross-company cache. Auto-reorders require the separately designed recurring-purchase API as their only authoritative state owner. This hides source-specific pricing and authorization behind the backend account API while exposing the simple row collection needed for rendering.

## Visual direction

Use a pale blue-gray workspace canvas, white or themed raised panels, a narrow persistent sidebar and a crisp blue-teal accent. Use the existing display sans font throughout the account interface so form and table labels do not inherit the storefront serif. Keep strong headings, thin borders and generous row spacing. A slim breadcrumb/context line precedes the page title. Reserve a solid primary button for Browse products or the next valid action. Status chips carry text and color.

The overview has no giant marketing block or invented spend chart. Its first panel is Recent orders. A compact product summary above the panel uses exact catalog counts and says Saved products, Negotiated prices and In review. These are links to filtered sections only if the target filter is implemented. Its right column is a pricing work queue. The company/team summary is a quiet sidebar footer.

At narrow widths the company identity becomes a header block, purchasing links remain visible as scrollable tabs, and Company/Personal settings sit in a disclosure. Order rows become stacked labeled records. Avoid a wide table that forces the entire page to scroll. Product workspace rows similarly stack while retaining visible price status and remove controls.

The prototype is a standalone composition with clearly marked sample data. Production retains the current site header for the first verified unit. Its existing compact height is acceptable. An account-aware simplification of the header can follow, using `usePathname` inside the already-client SiteHeader rather than moving every route or duplicating root providers. The account shell should not render a second store logo bar in production.

## States

- An approved company sees normal purchasing actions. Exact catalog price state remains authoritative. A displayed negotiated price does not promise it is currently applied at checkout.
- Pending membership gets a compact amber status notice. Product saving remains available. RequestPricing and team invitations obey existing gates.
- Declined membership gets contact care guidance. Do not imply it can request negotiated prices by retrying.
- Missing company uses the existing connection/onboarding card inside the same shell. No fake empty company dashboard.
- No orders shows a concise empty panel and Browse products. Zero product counts reflect actual zeroes.
- Pricing with no saved products points to search-to-save. An open request shows its real submission date/count. Newly saved products keep the none state until submitted.
- Loading uses the real panel geometry and no fabricated numeric values. Query failure keeps the route error boundary with Retry. Mutations preserve pending and failure feedback inline.
- Missing tracking says no tracking is available yet on the order detail. It does not draw a shipment timeline with inferred milestones.

## Routine purchasing

Keep Buy again for manual cart reordering. Observed cadence is helper text, such as Usually ordered about every 28 days, derived from `medianDaysBetween`. Add Auto-reorders as a distinct purchasing destination at `/account/auto-reorders`. It must use the recurring-purchase API, never infer active schedules from history. The overview can show the next processing date only for an actual active schedule returned by that API.

The required scheduled-purchase implementation needs company-owned product/quantity/cadence/start date records, pause/resume/cancel states, timezone and next-run rules, current availability and price validation, consent for saved payment usage, retry-safe provider idempotency, failure notification, and an owner-facing audit record. The dedicated route lists Active, Paused and Needs attention schedules. Each record shows product quantity, cadence, next processing date, shipping address, personally authorized saved card and per-order spending limit. It provides pause/resume/cancel actions with pending and failure feedback. The creation form needs explicit consent to recurring charges and automatic shipment, product/quantity, cadence, start date, shipping address, saved-card selection and maximum total. The confirmation repeats those terms. Failed payment, missing product or a price above the limit produces Needs attention rather than an undisclosed charge. A paused or cancelled record has no upcoming order date. Treat next processing date separately from delivery estimate. Backend implementation and idempotency belong to the separately assigned recurring architecture owner. Do not implement schedule UI against invented data fields before that contract exists.

## Tradeoffs accepted

- Retain storefront chrome for the first unit in exchange for avoiding a root-layout migration.
- Keep tracking on order detail in exchange for avoiding detail fetches for every overview order.
- Show exact catalog counts and bounded Recent orders in exchange for avoiding inaccurate company-wide order totals.
- Separate manual Buy again from Auto-reorders so automatic charges always have explicit recurring authorization and visible lifecycle controls.

## Alternatives considered

A tab-only storefront account redesign would be a smaller visual diff. It leaves company operations and personal settings mixed and makes more destinations compete on mobile.

A control-tower design with shipment columns, spend charts and upcoming deliveries would put operations first. Existing summary data cannot support those panels without new backend behavior. It exposes source and scope complexity to every page and encourages guessed statistics.

A product-first spreadsheet application is strong for large purchasing teams. It makes the first session and order follow-up less clear, and bulk cart addition needs a new interaction contract. The unified product workspace borrows its single-list strength without making every account page a spreadsheet.

## Open risks

Authenticated visual verification needs current Clerk and Convex development access. Historical portal verification does not prove the new UI. Negotiated-price display is separate from checkout application. Automatic purchasing remains unverified until the recurring schedule lifecycle, payment authorization and fulfillment handoff are implemented and exercised.

## Synthesis decision

Reserved for parent selection and grafting. This candidate proposes the operational workbench as the base.

## Next implementation step

Implement the grouped workspace shell and overview against existing account data, then verify approved, pending, empty and mobile states before replacing product management.
