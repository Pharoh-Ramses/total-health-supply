# M4 root assessment before cross-judge

Root read both contracts end to end. Candidate A is the preliminary base: ordinary Next rewrites fit a static partition and can be tested on loopback without a platform group, new SDK, or fallback configuration. B's fallback is untested, not a proved defect. Both preserve WMS on a separate host and keep publication/cutover gates open.

Scores use the seven outcomes in `m4-design-rubric.md`, 0 to 2 each. They grade the design contract, not implementation readiness.

| Outcome | A | B |
| --- | --- | --- |
| Explicit routes and precedence | 2 | 2 |
| Cloud-free local proof | 2 | 1 |
| Asset and optimizer ownership | 2 | 1 |
| Cookies, actions, auth and hard links | 2 | 2 |
| Composite SEO and standalone origins | 2 | 1 |
| Small config surface and route authority | 2 | 2 |
| Rollback and deletion gate | 2 | 2 |
| Total | 14 | 11 |

The root checked installed `proxy-request.js`: it sets `changeOrigin: true` and forwards the incoming Host as `x-forwarded-host`. The image server explicitly recognizes `/_next/image`; `image-config.js` has that default. A's explicit optimizer alias has stronger source grounding than guessing what a new wrapper changes, but it must still pass a real production-mode request. Public asset relocation and metadata routes need an emitted-HTML check. No new behavior is claimed from source alone.

Retain B's explicit `/shop`, `/member` and namespace reservations and its single path-authority check. A already includes those; this is convergence, not a second router. Reject the SDK dependency for this static partition unless local evidence disproves native rewrites. Keep A's separate catalog sitemap/index and robots discovery, rather than treating product sitemap XML URLs as page entries in a sitemap URL-set.

Tighten A before implementation: choose one unique shop asset namespace with subpaths where practical, avoid adding `/api/public-navigation` until a real caller needs it, preserve existing standalone behavior through an explicit topology setting, and fail closed on invalid composite origins. Do not introduce a framework of origin adapters. The first unit should prove routing, optimizer and cart/action forwarding before broad public-file or SEO cleanup. Shop editorial deletion remains blocked by unpublished replacement pages and the larger live-review gates.

Cross-judge is next. No app files, service settings, or branches changed during this assessment.
