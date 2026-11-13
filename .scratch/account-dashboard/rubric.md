# Dashboard design evaluation

Score each criterion from 1 through 5. Require supported workflow and safe recurring-purchase criteria to pass before selecting a base.

- Task hierarchy. A buyer can find orders, product pricing, reorder and auto-reorders before settings. Overview presents current work rather than promotional onboarding.
- Supported workflow. Catalog rows and permission states remain authoritative. No invented order totals, delivery events or active schedules. Tracking uses real carrier evidence.
- Product management. One list owns saved/requested/negotiated state. Add, remove, search and request pricing are clear and usable without duplicate product sections.
- Responsive accessibility. Purchasing remains navigable at 390px. Visible labels, keyboard controls and mutation feedback remain available. No page-wide horizontal overflow.
- Maintainability. Preserve existing server auth and boundary ownership. Minimal new components. No root-layout migration, N+1 order detail calls or duplicate status/pricing rules.
- Automatic purchasing. Separate manual reorder from consented schedule. Card/address/cadence/quantity/charge cap and pause/cancel/attention states have a clear real API contract.
