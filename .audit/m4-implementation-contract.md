# M4 first implementation unit

## Decision and scope

Use candidate A, native Next rewrites, with the cross-judge's smaller namespace and explicit topology changes. Root and judge agree on A; design scores were 14 versus 11 and 14 versus 9 respectively. The disagreement concerns B's underspecified action forwarding and duplicated route authority, not the selected base. These scores grade contracts, not runtime behavior.

Root independently checked `load-custom-routes.js`: the installed Next creates `${assetPrefix}/_next/:path+` to `/_next/:path+` beforeFiles rewrites. The action handler prefers `x-forwarded-host`; the proxy changes Host and sets that forwarded header. Start with `/shop-static` for shop JS, CSS, and optimizer, with `images.path` `/shop-static/_next/image`. Prove image bytes before accepting that source inference. Do not add a second image namespace unless a reproducible failure requires it.

This unit ends with a production-mode local routing proof and one stacked PR against `feat/marketing-m3`. It is not the whole M4 cutover. No public-file moves, broad SEO cleanup, shop editorial deletion, business publication, deployment, domain changes, real payment, or customer email. Native rewrite failure is evidence to report and fix at its source, not permission to install the SDK or introduce a fallback to the shop homepage.

## Workspace and configuration

The tool creates an isolated implementation worktree from exact M3 head `ffbdba68d180f4633f085718310ae30f61a7fd2b`. Work only there. Do not switch branches or alter root M3, M2, main, or their env files. Use Bun 1.3.14 and frozen lockfile install. Start no children or other worktrees.

Read `m4-grounding.md`, both contracts, `m4-design-judgment.md`, and installed relevant Next docs. Apply the TypeScript skill and read its principle leaves when editing typed code. Read the React checklist if changing multiple TSX components.

Use a small neutral typed route manifest consumed by config and marketing link/slugs helpers. No SDK, public-navigation API, origin-adapter framework, or blanket `/api` rewrite. Preserve current standalone mode by default; composite mode is explicit and fails closed on missing/invalid public or upstream origin. Validate origins: no path, query, fragment or credentials; HTTPS outside loopback; upstream must differ from public. Keep upstream origin server-only. A private/noindex local proof is not public SEO readiness. Do not add host-matched indexing headers that can propagate through rewrites.

Retain existing image allowlists and shop redirects. Marketing owns `/shop` -> `/products` so redirect Location stays public. Shop paths are products/categories/search/cart/checkout/account/member/sign-in/sign-up/manage, Clerk proxy, shop API search/contact/checkout/ShipStation handlers, and `/shop-static`. Marketing owns its own APIs, Studio, root/editorial pages, robots, and root sitemap. Use beforeFiles external rewrites with explicit method/path ownership; unknown APIs must not fall through to the shop.

Reserve shop/member and the asset namespace against CMS slugs. Preserve all caller pathname/query/repeated keys/fragment data in `resolvePublicHref`; do not reconstruct a search/product URL and lose parameters. Cross-zone callers touched by the spike must hard navigate. Preserve the host-only `ths-cart` contract and exact Server Action allowed public hosts. Do not use wildcard origins, disable CSRF, add cookie Domain, or copy app credentials into browser bundles.

## Required local proof

Write a rerunnable process-owning script, with concise safe receipts under `docs/marketing-evidence/M4/`. Reuse suitable existing verification helpers where practical; keep the probe scoped. Run real production builds and two loopback `next start` processes with distinct free ports, preserving existing servers. Scrub inherited deployment/mail/payment/shipping secrets and automatic env-file effects. Use only required public or Viewer settings copied privately by allowlist if needed. Never select/push a cloud Convex project. If backend fixtures are necessary, provision an explicitly anonymous local target on free ports and record its actual identity. Local synthetic records only.

Use existing labeled published Sanity fixtures via read-only fetch if available. Anonymous business `/` must remain marketing's unpublished 404; do not publish any business page to satisfy the probe. If a local Sanity response fixture is necessary, isolate it to the probe and label it routing/SSR evidence, not live Sanity or editor proof.

Pass conditions:

- Marketing's root 404 cannot fall back to shop. Contact/quote/ordering pages stay marketing. `/products`, `/search?q=a&page=2`, cart and explicit shop APIs reach shop. `/shop?x=1` redirects to the public `/products?x=1`, with no upstream host in Location.
- Marketing unprefixed chunks and shop `/shop-static/_next/static` chunks/font media return their intended content. `/shop-static/_next/image` produces the shop optimizer's valid image bytes and correct MIME/dimensions for a permitted local image. Remote image coverage remains separately recorded if unavailable.
- Marketing `/api/intake` and preview failure paths remain marketing; shop API search/contact and Clerk proxy preserve their handlers. Use safe rejection probes only, with outbound integrations disabled. Do not post a valid request to a real messaging/payment/shipping provider.
- Execute an actual rendered cart Server Action through the public origin, with its emitted action identity and a synthetic product. Recover the resulting host-only cookie, visit a marketing page, update quantity through the action, and verify the cart state. Test foreign Origin rejection with no mutation. A hand-set cookie, direct function import, or unit test does not satisfy this condition.
- Stop on a shop fallback for root, broken optimizer, upstream host leak, cookie Domain, or bypassed action origin guard. Retain failed evidence. Do not proceed to public-file/SEO/deletion cleanup until root reviews this proof.

Metadata/public-file collisions, composite sitemap/robots integration, standalone indexing, signed-in Clerk continuity, webhook happy paths, browser/media, performance, approved publication and hosted rollback remain follow-up gates. Document any emitted root metadata collision observed by the spike. Do not call M4 or the migration complete.

## Delivery

Run relevant route/link tests, marketing/shop typechecks and lint, and production builds needed by the proof. No mirror-origin push or force push. Use GitHub remote `github`, source Pharoh-Ramses/total-health-supply; create a ready PR against `feat/marketing-m3` with title explaining it is the local routing foundation. Link each created/pushed PR with the T3 link tool as the NEXT call. Describe exact checks, remaining gates and rollback to standalone config. Keep credentials/logs private, clean up only owned processes, and return promptly. No watchers, polls or babysitting. Final line: PR <URL>, head <SHA>, checks and reviews <state>.
