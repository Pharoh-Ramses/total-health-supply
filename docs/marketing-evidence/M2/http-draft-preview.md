# HTTP draft preview

This check proves server draft reads and refresh for one labeled fixture. It does not prove Studio sign-in, Presentation mutation messages, click-to-edit, or section add, reorder, and remove.

## Boundary

Project `ls1p5cep`, dataset `development`, origin `http://localhost:3002`. The dev server for this checkout was already listening on port 3002. The CLI user token was used only by `sanity exec --with-user-token` to write the fixture and its preview capability. The app kept the existing server-only Viewer token in ignored `.env.local`. The two tokens were distinct. Neither value was printed.

## Retained fixtures

Published id `page-b7eebe9d01865f31337899eeb6d5d77b59f3d02a5decd471e1bdcd6b7a99a67e`.

Draft id `drafts.page-b7eebe9d01865f31337899eeb6d5d77b59f3d02a5decd471e1bdcd6b7a99a67e`.

Preview capability id `drafts.m2-draft-isolation-preview-secret`, type `sanity.previewUrlSecret`, studio URL `http://localhost:3002/studio`. The script creates or replaces only that capability record. It does not call `createPreviewSecret`, so expired secrets are left in place. The installed SDK treats a secret as valid for 3600 seconds after `_updatedAt`. The document stays after the check.

Slug `/m2-draft-isolation-check`. The page is `noIndex`. Provenance source path and source hash are both `m2-draft-isolation-check`.

Published hero heading: `Synthetic published isolation heading`.

Draft hero headings toggle between `Synthetic draft isolation heading alpha` and `Synthetic draft isolation heading beta`. The second run ended on alpha. Create-if-absent refused to replace a fixture whose shape did not match. No business document was imported, unpublished, or deleted.

## Cause fixed before the check passed

The first enable request returned 400 and set no draft cookie. `@sanity/preview-url-secret` always puts `sanity-preview-perspective` on the enable URL, and `validatePreviewUrl` copies that parameter onto the redirect. `previewRedirectPath` rejected every query, including that SDK parameter. The guard now accepts only the SDK redirect parameters and returns the document path. A secret parameter or `next` parameter still returns null. The dev server picked up the change. No production server replaced the process on port 3002.

## Commands and results

Bun 1.3.14 at `/tmp/bun-1.3.14/bin/bun`, from `apps/marketing`.

`bun run verify:draft-preview` passed twice. The first pass moved the draft heading from alpha to beta. The second pass moved it from beta to alpha. Anonymous responses stayed on the published heading.

Observed public markers from the second pass:

- Missing and invalid capability: 401, no `Set-Cookie`.
- Path `/contact`: 400, no `Set-Cookie`.
- Path `https://evil.example/steal`: 404, no `Location`.
- Valid capability: 307 to `/m2-draft-isolation-check`.
- Draft read and post-patch refresh: 200, draft heading only, stega characters present, robots `noindex`.
- Draft `Cache-Control` on the dev server: `no-cache, must-revalidate`. It was not `public` and had no positive `s-maxage`. This is the dev server header, not a production CDN measurement.
- Disable: 307, `__prerender_bypass` cleared. A follow-up with any residual cookie and a cookie-free request both showed the published heading and no stega.
- Sitemap did not list the slug.
- Viewer and CLI leak comparisons both ran against the HTML and 21 same-origin scripts from the draft page. `leakFound` was false.

`bun run test` passed, including `verify-import-apply.ts`. `bun run typecheck` passed. `bun run lint` passed with the existing `brand-logo-mark.tsx` image warning. `bun run build` passed. `/`, `/contact`, and `/sitemap.xml` stay static at 30 seconds. Draft routes and slug pages stay dynamic. The HTTP requests above hit the dev server, not `next start`.

## Root production-server check

The root reviewed the redirect guard at head `055fa86bba8972c1926be120d7072f47db4480a9`, stopped this checkout's development server, and started the existing production build with `bun run start` on port 3002. The same `bun run verify:draft-preview` command passed against `next start`.

The draft response had `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`. Missing and invalid capabilities returned 401 with no cookie. The valid capability returned 307 to the fixture path. Draft reads returned 200, and the guarded change from alpha to beta appeared on the next cookie-bearing request. Anonymous responses retained the published heading. Disable cleared the bypass cookie, and the residual-cookie request showed published content. The fixture stayed noindex and outside the sitemap.

Both token comparisons ran against the HTML and 12 same-origin production scripts. Neither the server Viewer token nor the distinct CLI token appeared. The check used an HTTP client cookie jar, not browser automation. It does not establish browser cookie behavior on a hosted HTTPS deployment or the Studio editing loop.

The production server remains on `http://localhost:3002`. The existing Studio Preview tab was reloaded against it. No business import, asset upload, unpublish, or deletion ran. The retained draft now ends on beta; the capability's validation window starts from this run's update.

## Trail

The 2026-11-05T18:20:25Z entry says a draft-first import no longer patches published content. In this checkout `decideImportWrite` requires the existing id to be the draft id when the plan does not publish, and `verify-import-apply.ts` expects a conflict when only the published home document exists. `bun run test` passed that file. This session did not replay the pre-fix failure.

The 2026-11-05T18:21:56Z entry names head `24684d1` and says the business import was unapplied. That head was the checkout tip at the start of this check. This check did not apply the business import. The entry does not claim Studio editing is verified. This session did not open Studio.
