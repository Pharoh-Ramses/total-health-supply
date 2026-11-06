# Marketing migration status

Snapshot for the unmerged stack. Heads below are the GitHub heads observed with this review, except PR 40's evidence commit, which is the child of `1e070f8`. Nothing here is a cutover approval or a stack merge recommendation. No exact-head browser or performance verdict exists.

## Checkpoints

PR 37, `feat/marketing-m1` at `08bff31`, base `main`. The public marketing app is extracted. M1 evidence records production route smoke, a missing-delivery 503, and a partial header-destination check. Shared-browser snapshots timed out. Authenticated shop round trip and matched performance probes are open. [M1 root review](../M1/root-review.md).

PR 38, `feat/marketing-m2` at `9fcf45f`, base `feat/marketing-m1`. Development dataset `ls1p5cep/development` holds the imported business drafts and practice image assets. `docs/marketing-evidence/M2/cli-lifecycle.md` records two passing CLI section, publish, and unpublish runs for labeled fixtures. Studio click-to-edit, Presentation messages, drag-and-drop, and Visual Editing were not exercised. Business homepage, practice, and legal pages stay unpublished.

PR 39, `feat/marketing-m3` at `ffbdba6`, base `feat/marketing-m2`. The local anonymous intake loopback recorded contact and quote receipts, replay, conflict, and restart recovery. Notification notice stayed `unconfigured`. No SendGrid send was proven. WMS `/intake` authorization is source order: `requireWmsAccess()` before the private readers. Signed-in staff recovery was not exercised. [M3 root review](../M3/root-review.md).

PR 40, `t3/m4-native-routing-foundation`, base `feat/marketing-m3`. Local composite routing, `/shop-static` assets, discovery documents, and a loopback rollback rebuild are in the branch. The Bun production loopback at application head `1e070f8` fails one check: `/manage/listings` is `noindex` and its social images use `http://localhost:3000`. See [final-review.md](./final-review.md).

## Still open

- Publish the business homepage, practice pages, and legal pages. Anonymous `/` is still the marketing 404.
- Sanity Studio UI: sign-in, click-to-edit, Presentation, and drag-and-drop.
- Staff sign-in for shop Clerk through the public origin, and WMS recovery on its own host. Account and payment 500s in the M4 probe are the synthetic Clerk key.
- Live intake: deploy the separate intake backend and set server-only intake settings, including a verified trusted network header. The M3 loopback used a local anonymous backend and did not send mail.
- Live catalog and warehouse inventory. The M4 catalog is a read-only local fixture.
- Shop `/manage` authorization. Routing and `noindex` do not authorize merchandising mutations.
- Management social URLs. The management root layout has no `metadataBase`, so Open Graph resolves to `http://localhost:3000`.
- Browser journeys, media, and performance.
- Hosted cache, protection so the upstream host is not indexed on its own, and rollback of an immutable previous shop artifact.
- Operator review, a marketing Vercel project, and an explicit deploy. Preview checks on the existing shop and WMS projects do not create that project.

WMS and Convex remain the commerce authority. Standalone stays the default until a later approved cutover.
