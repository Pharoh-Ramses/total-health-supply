# Dashboard implementation contract

The client needs a company purchasing dashboard with useful products, pricing requests, orders, shipment tracking, reorders and automatic recurring purchases.

Use the Sol workbench as the visual base. Its persistent grouped navigation, readable order rows and separate pricing work queue fit the company dashboard. Borrow the Grok candidate's bounded overview reads and single product catalog. Do not add the purchase-history detail walk to the overview.

Parent rubric scores, each out of five. Independent Grok cross-judgment is pending.

| Criterion | Sol | Grok |
| --- | --- | --- |
| Task hierarchy | 5 | 3 |
| Supported workflow | 4 | 4 |
| Product management | 5 | 4 |
| Responsive accessibility | 4 | 3 |
| Maintainability | 5 | 3 |
| Automatic purchasing | 4 | 3 |

Sol's dashboard gives orders room and puts low-frequency settings in separate groups. Grok's purchasing book compresses product and order tasks into narrow columns and introduces a custom loader/type layer that repeats the backend union. Reject that repeated transport model. Keep API-derived account types. Preserve Grok's prohibition on unbounded historical order fan-out.

The initial UI unit owns the shell, navigation, overview, unified products/pricing, order presentation/detail/tracking, and loading/error states. Keep all existing company and personal settings working. Use a sans font throughout account routes, clear panels, the project's blue/teal tokens, restrained borders, visible keyboard focus and 44px touch controls.

Overview reads portal, one page of orders, catalog and team. No invented company spend, in-flight shipment total or delivery date. Catalog counts link to real filters. A compact Auto-reorders entry can link to its route once the schedule UI is implemented. Do not add a broken link meanwhile.

Products use one catalog collection, with search/filter, save/remove, current retail/negotiated/requested states and existing RequestPricing. Retain onboarding's SavedProductsEditor behavior. Extract its search for reuse if useful, but remove the duplicate saved-product display from account/products.

Order detail maps account.order.tracking once into PortalShipment with trackingUrlFor, then renders ShipmentTracking. Preserve reorder/invoice actions. No invented carrier delivery events. Order rows use existing status formatting and a clear detail action.

Automatic purchases have their own /account/auto-reorders route and backend API. No disabled pretend setup route is a completed feature. That unit uses the selected recurring contract after its safety review. No automatic charge is possible without explicit recurring consent and deployment execution configuration.

Keep the root layout and its providers. A small pathname-aware presentation wrapper may simplify storefront chrome on account routes if needed. Do not migrate all app routes merely to hide the large promotional footer. Preserve shopping navigation, cart, theme and personal sign-in controls.

Verification must exercise the authenticated development account at 1440px and 390px. Baseline images are before-desktop.png and before-mobile.png. Real app is on localhost:3020 with development Convex override. Production services and charges are outside verification.
