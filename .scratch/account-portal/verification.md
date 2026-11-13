# Account portal verification

Verified on 2026-11-12 in the account portal worktree against development Convex `cheerful-crow-480` and Clerk test keys. Production was not deployed or modified.

## Automated checks

- Backend lint and generated API check passed.
- Full backend suite passed, with 225 Vitest tests and the domain, Woo transform, and intake boundary scripts.
- After retaining the deployed storefront's order endpoints, the account and access suites passed all 13 tests.
- Web typecheck passed. Web lint passed with the existing brand-logo image warning.
- Full web tests passed, including seven verification scripts and 55 Vitest tests. The final account action and payment route check passed 27 tests.
- Production build passed with temporary localhost shop and marketing origins. Existing metadataBase warnings remain.
- Independent review found contradictory guidance for declined memberships. Fixed it to direct the shopper to customer care. No other actionable findings or suppression comments were reported.

## Authenticated browser checks

Chromium drove the actual Next app at localhost:3020 and the development backend with a dedicated Clerk test user and practice.

- Signed-in onboarding frame, pending practice overview, and all eight account navigation sections rendered.
- Mobile viewport at 390 pixels had no horizontal overflow.
- Billing and shipping addresses saved through the UI and persisted after reload.
- A test colleague linked through the real account mutation appeared in Team. UI removal, including confirmation, removed their access and row. Clerk invitation delivery was covered by action tests; no invitation email was sent during this browser check.
- A catalog product saved through the UI. Requesting its negotiated price persisted an open request and rendered In review after reload.
- A synthetic sandbox order appeared under the test practice. Its invoice rendered and produced a Letter-size PDF with the print button hidden in print media.

Local evidence includes overview-desktop.png, overview-mobile.png, onboarding-desktop.png, and invoice.pdf beside this file. Development fixture records are labeled Sol Portal Verification. Invoice fixtures use an unknown SKU and held fulfillment, without changing inventory.

## Limits and rollout

Square sandbox returned 401 UNAUTHORIZED during live card verification. Card creation, removal, and charging remain unverified against Square. Automated tests cover authenticated actions, card ownership, idempotency, and unknown payment outcomes.

The existing commerce order endpoints remain available for the currently deployed storefront. Remove them only after the new storefront is promoted. The new portal uses the account API.

This work displays negotiated prices and submits requests. Applying those prices at checkout, shared payment cards, a shared address book, paying unpaid orders, and emailed invoices remain outside this change.

## Decisions

Model the Domain shaped the portal and payment-source unions and the account navigation table. Boundary Discipline keeps client authorization in Convex and obtains checkout identity from Clerk. Separate Before Serializing Shared State kept the two implementation worktrees independent until integration. Prove It Works required actual backend handlers, browser mutations, and print rendering in addition to compilation.
