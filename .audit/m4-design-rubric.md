# M4 routing comparison

Judge each candidate 0, 1, or 2 on these outcomes. A high score does not waive deployment or publication gates.

1. Route ownership is explicit, including `/shop`, `/member`, `/__clerk`, shop integrations, marketing intake and preview APIs. Rewrites win over the editorial catch-all and preserve query strings and deep links.
2. Local HTTP proof needs no cloud writes, invented project identity, fallback dependency, or customer traffic. A claimed proxy capability must be exercised, not inferred from its config validator.
3. Static chunks, fonts, image optimizer, public assets and metadata images have distinct, testable ownership. Public paths are not assumed to follow `assetPrefix`.
4. Cart cookie and Server Action requests retain the public host and correct owning app. Clerk remains on shop routes. Cross-zone links use hard navigation.
5. Composite robots allow public catalog crawling and omit private/editor paths. Root sitemap ownership is unique, with valid discovery of category URLs and product shards. A sitemap URL-set must not list another sitemap XML as though it were a page; use sitemap-index or robots discovery as appropriate.
6. The implementation exposes one small config surface and one route authority. Derived routing, link classification and reserved slugs must agree without several manually copied prefix lists.
7. Rollback remains possible while business content is unpublished. Route deletion requires anonymous replacement pages and verified composite ownership; labeled fixtures do not authorize business publication or removal.

Root has read candidate B and the installed multi-zone and asset-prefix guides. Candidate B correctly separates JS/CSS prefix behavior from public assets. Installed `image-config.js` confirms the default optimizer path is `/_next/image`; namespacing that path still needs a real request. The SDK wrapper's behavior has not been tested. Its fallback dependency is a stated uncertainty, not a demonstrated failure. The native candidate is still pending; no winner has been selected.
