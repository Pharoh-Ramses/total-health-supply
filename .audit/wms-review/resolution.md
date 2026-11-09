# Review resolutions

Two independent Codex reviewers inspected backend behavior and the staff UI after the Claude worker reached its rate limit. Their reports preserve the findings as observed, before fixes.

- Definitive ShipStation rejections now evaluate business readiness without treating the previous send error as a permanent blocker. A handler regression covers retry.
- Legacy paid checkouts attach a matching fulfillment by storefront and payment reference instead of reserving twice. A handler regression covers recovery.
- Weight edits refresh affected open orders in indexed pages. A handler regression covers queue counters and shipment job creation.
- THS retail fulfillment no longer requires a separate wholesale client price. Other storefronts retain wholesale-price validation. A new-product publish and paid-checkout test covers this path. Stored wholesale totals are invoice/pricing fields, not acquisition-cost estimates.
- Receipt corrections now have a user-visible operation reference and canonical digest. Replays return the original result; conflicting contents are refused. The UI resets only after confirmed success.
- Ordinary product edits no longer send QuickBooks mapping. Mapping has its own explicitly confirmed form.
- In-flight cancellation shows that the order was not cancelled.
- Three redundant comments were removed. No application type or lint suppressions were added.

The review was not cross-family after Claude became unavailable. Reviewers used Codex under the user's instruction to continue with Codex. Browser behavior and live provider requests were not exercised.
