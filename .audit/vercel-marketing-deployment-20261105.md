# THS Vercel build settings and marketing deployment

The shop and WMS build machine settings changed from fixed Turbo to fixed Standard. The new marketing project also uses fixed Standard. Runtime function regions, Fluid compute, and runtime concurrency settings were preserved. Unaffected-project deployment skipping was already enabled and remains enabled on all three projects. Other Rume Health projects were not changed.

All three projects now build the selected app with `next build` and install with `npx --yes bun@1.3.14 install --frozen-lockfile`. Source outside each app root is included for workspace packages. The preceding shop deployment logged that Turbo filtered out `THS_SITE_INDEXING`; its public robots file consequently blocked all crawlers. Building Next directly preserves the configured indexing value. The rebuilt live shop now returns `index, follow` on `/products` and allows catalog crawling with its existing sitemap URLs.

The marketing project is `total-health-supply-marketing`, project id `prj_oQko3S1wBxSLKx2WZ1XeTblPECYy`, rooted at `apps/marketing`. It is connected to the GitHub repository with production branch `main`. Both new builds use merged source `1f90c1bcb42c0d7326a00f7fe1c99c841cc835c1`.

- Marketing deployment `dpl_35zkdDpxMZAUSYZAX5tsTiWZySLR` is READY.
- Shop corrective deployment `dpl_7VsyeQnp5CZB6iP9EsSYBSiYod1r` is READY.
- Marketing URL is https://total-health-supply-marketing.vercel.app/contact.
- Hosted Sanity Studio is https://total-health-supply-marketing.vercel.app/studio.

Marketing uses standalone routing, private indexing, the existing shop URL, and the public read-only catalog URL. Its server-only Viewer credential was installed as a sensitive Vercel variable. Sanity CORS now permits the exact marketing origin with credentials so editors can sign in remotely. No wildcard origin was added.

Prove It Works verification exercised the deployed HTTP routes and JavaScript, rather than inferring success from build state. Contact, quote, ordering, and Studio return 200. The homepage and business practice/policy routes return 404 because their Sanity documents remain drafts. Marketing robots disallow crawling. The Viewer token was absent from route HTML and all 36 served same-origin scripts. An empty intake probe returned 503 unavailable. The public shop links use the existing storefront. Browser sign-in and Presentation interactions were not exercised.

No business content was published, cloud Convex backend deployed, customer message sent, custom domain changed, or topology cut over. Quote/contact intake still needs the separately authorized dedicated backend deployment and configuration. The existing shop remains the front door. WMS was not redeployed just to apply its settings for future builds.

Current Vercel listed rates are $0.105 per build minute for Turbo and $0.014 for Standard. These are published rates, not a measured savings claim. Total cost depends on build duration and other project usage. Existing accrued charges remain.

Evidence is retained alongside this file in `vercel-build-costs-20261105.json`, `vercel-build-settings-final-20261105.json`, `vercel-marketing-live-20261105.json`, and `vercel-marketing-hosted-checks-20261105.json`. The earlier `postmerge-live-http.json` captures the indexing failure before the corrective rebuild.
