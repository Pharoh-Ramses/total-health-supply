# M4 local routing loopback

This is a loopback proof of the native composite router. It is not a public cutover.

Starting head `a7fe1d5d3d74c59404d3197bc3a14ec39a35d237`. Public origin `http://127.0.0.1:3002`. Shop upstream `http://127.0.0.1:3000`. Catalog fixture `http://127.0.0.1:3222`. No Convex deployment was selected. Sanity was read anonymously from published `ls1p5cep/development` only. Inherited deployment, mail, payment, and shipping variables were set empty before Next loaded local env files. The cart cookie value is not recorded.

Catalog data source: Mocked catalog DTO derived from the storefront catalog row and public mappers. One labeled synthetic product. Not Convex persistence and not live warehouse inventory. Protocol `Convex HTTP POST /api/query with convex_encoded_json`. Persistence `none`. Live inventory `false`. Cloud proxy `false`. Allowed reads 31. Rejected unknown reads 0. Rejected writes 0.

Shop request log lines: 122. Action ids come from server-reference-manifest exported names and must also appear in a client chunk emitted by the rendered product page: add `40acc88fbaf2bd8f1cbaa2d223dad4dc279e6eba4f` in `/shop-static/_next/static/chunks/0-bm18b9knqou.js`, update `60b8fd6a809a28540b4e864839c95adc260e11c67a`.

The production product route renders the labeled synthetic row through the public origin. The probe reads that page's add-action id from the client chunk the page serves, posts that action with the rendered product identity, then renders the cart and updates the quantity. This is mocked catalog data, not Convex persistence or live inventory. A separate GET /manage/listings checks the management document's robots meta and does not submit the form or call a management mutation. Foreign-origin rejection requires a request-specific CSRF diagnostic and no replacement cart cookie. Account and payment failures are not authenticated functionality. Browser interaction was not run.

| Check | Result | Detail |
| --- | --- | --- |
| production builds | pass | marketing and shop next build exited 0 |
| marketing root 404 | pass | status 404 |
| contact stays marketing | pass | status 200 |
| composite links use validated public origin | pass | stale standalone marketing/shop origin settings must not override composite routing |
| quote stays marketing | pass | status 200 |
| ordering stays marketing | pass | status 200 |
| products reach shop | pass | status 200 |
| search page reaches shop | pass | status 200 |
| cart reaches shop | pass | status 200 |
| shop redirect public location | pass | status 308 location /products?x=1 |
| shop slash redirect | pass | status 308 /shop?x=1 -> /products?x=1 |
| distinct chunks | pass | marketing 200 prefixed 404 shop 200 unprefixed 404 |
| font path ownership | pass | marketing 200 font/woff2 shop 200 font/woff2 |
| shop optimizer bytes | pass | status 200 type image/png png 32x32 match true |
| intake stays marketing | pass | status 503 |
| revalidate stays marketing | pass | status 503 |
| draft preview stays marketing | pass | status 503 |
| unknown api stays marketing | pass | status 404 |
| shop search api | pass | status 200 |
| shop contact rejection | pass | status 400 |
| payment rejection | pass | status 500; config or Clerk gate; not a completed payment |
| shipstation rejection | pass | status 503 |
| account reaches shop boundary | pass | status 500; shop boundary only |
| signed-in session not established | pass | status 500; a 500 from the synthetic Clerk key is not authenticated functionality |
| rendered product detail | pass | status 200 title true add true sku true wholesale-hidden true |
| shop metadata uses public shop-static assets | pass | canonical true robots index, follow header absent |
| marketing metadata keeps root assets | pass | contact icons true |
| public /shop-static/favicon-32x32.png | pass | status 200 type image/png disk true |
| public /shop-static/apple-touch-icon.png | pass | status 200 type image/png disk true |
| public /shop-static/android-chrome-512x512.png | pass | status 200 type image/png disk true |
| public /shop-static/ths-logo.svg | pass | status 200 type image/svg+xml disk true |
| shop manifest | pass | status 200 type application/manifest+json; charset=utf-8 start /products |
| open graph image ownership | pass | shop 200 1200x630 marketing 200 image/png |
| marketing root icon stays on marketing | pass | status 200 type image/png |
| composite robots | pass | public 200 upstream 200 |
| public marketing pages stay indexable | pass | contact index, follow quote index, follow |
| management listings stay noindex | pass | status 200 robots noindex, nofollow, nocache googlebot noindex, nofollow header absent writes 0 shop 2 wholesale false |
| management social URLs stay on the public origin | pass | og http://127.0.0.1:3002/shop-static/opengraph-image twitter http://127.0.0.1:3002/shop-static/opengraph-image |
| editorial sitemap | pass | status 200 urls 3 leak none |
| catalog sitemap | pass | status 200 urls 3 leak none |
| catalog sitemap index | pass | status 200 type application/xml; charset=utf-8 cache public, max-age=3600 locs 2 |
| product sitemap shard | pass | status 200 urls 1 leak none |
| llms stays marketing | pass | status 200 |
| shop served its namespaced assets | pass | shop request log |
| rendered product emits add action | pass | /shop-static/_next/static/chunks/0-bm18b9knqou.js |
| add action host-only cookie | pass | status 200 attributes path,expires,max-age,httponly,samesite type text/x-component cookies ths-cart markers M4 local synthetic,itemCount body 2:"$Sreact.fragment" 3:I[339756,["/shop-static/_next/static/chunks/2xi8blr--fs4h.js","/shop-static/_next/static/chunks/3exokyziuuf9m.js"],"default"] 4:I[837457,["/shop-static/_next |
| marketing get preserves cart cookie | pass | status 200 |
| rendered cart emits update action | pass | status 200 scripts 15 |
| quantity update | pass | status 200 cookie 4 sent json length 437 rendered 200 four true value true shop GET /cart no-action no-cart-cookie bytes 0 - / GET /cart no-action no-cart-cookie bytes 0 - / GET /cart no-action cart-cookie bytes 446 value-bytes 437 items 1 - / GET /cart no-action cart-cookie bytes 446 value-bytes 437 items 1 - / POST /cart action cart-cookie bytes 446 value-bytes 437 items 1 33 / POST /cart action cart-cookie bytes 446 value-bytes 437 items 1 33 / GET /cart no-action cart-cookie bytes 446 value-bytes 437 items 1 - / GET /cart no-action cart-cookie bytes 446 value-bytes 437 items 1 - type text/x-component cookies ths-cart markers M4 local synthetic,itemCount body 2:"$Sreact.fragment" 3:I[339756,["/shop-static/_next/static/chunks/2xi8blr--fs4h.js","/shop-static/_next/static/chunks/3exokyziuuf9m.js"],"default"] 4:I[837457,["/shop-static/_next |
| foreign origin rejected | pass | status 500 CSRF diagnostic true no replacement cart cookie true |
| shop saw search query | pass | shop request log |
| no marketing fallback on shop | pass | shop lines 122 |
| shop saw optimizer and cart post | pass | shop request log |
| collision inventory | pass | 16 overlapping public files |
| standalone marketing releases shop routes | pass | products 404 |
| private builds keep marketing and shop pages noindex | pass | private standalone contact, quote, and product HTML plus both robots documents |
| standalone shop keeps legacy asset URLs | pass | status 200 chunk /_next/static/chunks/3i1leki-k283w.js |
| standalone legacy icon | pass | status 200 type image/png |

## Root file overlap

Shop metadata files are also served under `/shop-static`. Root copies stay for standalone mode and for the optimizer. This table records that overlap. It does not remove marketing's root files.

| Path | Kind | Same bytes | Public status | Upstream status |
| --- | --- | --- | --- | --- |
| /android-chrome-192x192.png | public-file | yes |  |  |
| /android-chrome-512x512.png | public-file | yes |  |  |
| /apple-touch-icon.png | public-file | yes |  |  |
| /favicon-16x16.png | public-file | yes |  |  |
| /favicon-32x32.png | public-file | yes |  |  |
| /images/practices/assisted-living-solutions.jpg | public-file | yes |  |  |
| /images/practices/concierge-medical-solutions.jpg | public-file | yes |  |  |
| /images/practices/direct-primary-care-solutions.jpg | public-file | yes |  |  |
| /images/practices/laboratory-solutions.jpg | public-file | yes |  |  |
| /images/practices/medspa-solutions.jpg | public-file | yes |  |  |
| /images/practices/obgyn-solutions.jpg | public-file | yes |  |  |
| /images/practices/peptides-iv-solutions.jpg | public-file | yes |  |  |
| /images/practices/sud-solutions.jpg | public-file | yes |  |  |
| /images/practices/urgent-care-solutions.jpg | public-file | yes |  |  |
| /site.webmanifest | public-file | yes |  |  |
| /ths-logo.svg | public-file | yes |  |  |
| /robots.txt | http | no | 200 | 200 |
| /sitemap.xml | http | no | 200 | 200 |
| /site.webmanifest | http | yes | 200 | 200 |
| /favicon.ico | http | no | 404 | 404 |
| /favicon-32x32.png | http | yes | 200 | 200 |
| /apple-touch-icon.png | http | yes | 200 | 200 |
| /icon.png | http | yes | 200 | 200 |
| /opengraph-image | http | yes | 200 | 200 |
| /ths-logo.svg | http | yes | 200 | 200 |
| /images/practices/medspa-solutions.jpg | http | yes | 200 | 200 |

## Open gates

- browser interaction — this proof is CLI HTTP only
- mocked catalog fixture is not Convex persistence or live inventory
- signed-in Clerk and WMS — account and payment 500s are not authenticated functionality
- performance
- hosted cache and hosted rollback — the local rehearsal rebuilds loopback processes only
- direct upstream indexing — shop composite robots disallow all, but noindex headers are not host-matched because they would ride the rewrite. Hosted protection is unresolved
- shop /manage authorization is a separate deployment gate — routing and noindex are not staff authorization
- draft business pages still 404 and block cutover
- remote image optimizer
- no Vercel project was provisioned and no deployment ran

To return to standalone mode, unset `THS_SITE_TOPOLOGY` and `NEXT_PUBLIC_THS_SITE_TOPOLOGY`, rebuild both apps, and restart them with standalone origins. Changing runtime environment variables alone does not replace compiled asset URLs. Standalone configs omit the marketing rewrites, shop asset prefix, image path, and allowed action origins. This script rehearses that rebuild on loopback after the composite checks. The pre-M4 shop deployment remains the public front door. Hosted rollback was not run.

Result: pass.
