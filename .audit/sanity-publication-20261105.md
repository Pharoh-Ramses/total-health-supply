# Sanity marketing publication

The user explicitly authorized publishing the migrated Sanity content. Published 25 business documents in project `ls1p5cep`, dataset `development`, using the logged-in Sanity CLI and document publish actions. The set contains the homepage, nine practice pages, three policies, two M3 landing pages, six testimonials, three partners, and site settings.

The allowlist comes from the M2 business import receipt and M3 seed manifest. The M2 receipt also contains one skipped fixture, which is explicitly excluded. Make Operations Idempotent shaped execution: read current draft and published state, topologically order referenced documents, publish with expected draft revisions, and skip already published documents. A dry-run recheck found 0 pending publications and 25 skips. The local before snapshot is retained with mode 0600 and must not be committed because it includes protected preview capability documents.

Before publishing, validation found exactly 37 reference.not-published errors and no other error codes. Publishing the referenced testimonials, partners, and practice pages before the homepage removed all validation errors. After publication, all 25 published documents were read back and none retained a draft. All 16 documents outside the selected business set remained unchanged, including images and test fixtures.

Prove It Works shaped completion: anonymous HTTP requests checked all 17 hosted routes. The homepage, nine practice pages, three policies, two code-owned landing routes, contact, and Studio all returned 200. Each marketing content page rendered one heading, the expected canonical origin, and no localhost URL, synthetic heading, or internal merchandising sentence. This is HTTP evidence, not a browser interaction claim.

The first hosted pass still saw cached homepage and privacy 404s. A marketing-project-only hard eviction of the `marketing-editorial` cache tag caused fresh rendering. The final homepage response was 200 REVALIDATED, and privacy was 200. No build or redeployment was required.

Site URL: https://total-health-supply-marketing.vercel.app/
Studio URL: https://total-health-supply-marketing.vercel.app/studio

Search indexing remains private on the marketing staging host. Existing storefront routing and domains are unchanged. Contact and quote submission still require the dedicated intake backend deployment and configuration. No Convex deployment, customer message, payment, shipping operation, new fixture publication, or domain cutover occurred.

Evidence:

- `sanity-publication-receipt-20261105.json` records every publication and protected-document checks.
- `sanity-before-publication-validation-20261105.json` records the 37 initial reference errors.
- `sanity-after-publication-validation-20261105.json` is an empty error list; CLI exited 0.
- `sanity-publication-plan-20261105.json` is the final idempotent recheck with all actions skipped.
- `sanity-publication-http-20261105.json` records the passing 17-route hosted check.
- `publish-marketing.cjs` and `verify-published-marketing.py` retain the rerunnable operations.
