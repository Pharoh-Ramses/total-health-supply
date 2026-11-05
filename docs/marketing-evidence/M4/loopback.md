# M4 local routing loopback

This is a loopback proof of the native composite router. It is not a public cutover.

Public origin `http://127.0.0.1:3002`. Shop upstream `http://127.0.0.1:3000`. No Convex deployment was selected. Sanity was read anonymously from published `ls1p5cep/development` only. Inherited deployment, mail, payment, and shipping variables were set empty before Next loaded local env files. The cart cookie value is not recorded.

Shop request log lines: 35. Action ids come from server-reference-manifest exported names: add `40a875fc5841fe0133a00a7271a62951cfadfd6b11`, update `602e0a21c6f84b007da58c0113e37d8bfc95edb7c8`.

The add action is verified in a publicly served client chunk, then called with synthetic product arguments. No catalog backend is configured, and the probe does not render a valid product detail page or exercise its add button. This proves HTTP action forwarding and cookie behavior, not the complete rendered product-to-cart journey. The cart page and its update-action chunk are rendered and checked. Foreign-origin rejection requires a request-specific CSRF diagnostic and no replacement cart cookie.

| Check | Result | Detail |
| --- | --- | --- |
| production builds | pass | marketing and shop next build exited 0 |
| marketing root 404 | pass | status 404 |
| contact stays marketing | pass | status 200 |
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
| payment rejection | pass | status 500 clerk gate remains open |
| shipstation rejection | pass | status 503 |
| account reaches shop boundary | pass | status 500 |
| add action emitted in shop chunk | pass | /shop-static/_next/static/chunks/01hn98k9i4scf.js |
| add action host-only cookie | pass | status 200 attributes path,expires,max-age,httponly,samesite type text/x-component cookies ths-cart markers itemCount body 2:"$Sreact.fragment" 3:I[339756,["/shop-static/_next/static/chunks/2xi8blr--fs4h.js","/shop-static/_next/static/chunks/3exokyziuuf9m.js"],"default"] 4:I[837457,["/shop-static/_next |
| marketing get preserves cart cookie | pass | status 200 |
| rendered cart emits update action | pass | status 200 scripts 15 |
| quantity update | pass | status 200 cookie 4 sent json length 437 rendered 200 four true value true shop GET /cart no-action no-cart-cookie bytes 0 - / GET /cart no-action cart-cookie bytes 446 value-bytes 437 items 1 - / POST /cart action cart-cookie bytes 446 value-bytes 437 items 1 33 / GET /cart no-action cart-cookie bytes 446 value-bytes 437 items 1 - type text/x-component cookies ths-cart markers M4 local synthetic,itemCount body 2:"$Sreact.fragment" 3:I[339756,["/shop-static/_next/static/chunks/2xi8blr--fs4h.js","/shop-static/_next/static/chunks/3exokyziuuf9m.js"],"default"] 4:I[837457,["/shop-static/_next |
| foreign origin rejected | pass | status 500 CSRF diagnostic true no replacement cart cookie true |
| shop saw search query | pass | shop request log |
| no marketing fallback on shop | pass | shop lines 35 |
| shop saw optimizer and cart post | pass | shop request log |
| collision inventory | pass | 16 overlapping public files |

## Collisions for the next unit

Public origin serves the marketing copy of overlapping root files. Nothing was moved.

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

- browser interaction
- rendered product-to-cart journey with an existing catalog product; this probe posts a client-exported action with synthetic arguments
- signed-in Clerk and WMS
- performance
- hosted cache and rollback
- composite robots and sitemap — marketing robots.ts was not switched
- public file moves and root metadata ownership
- draft business pages still 404 and block cutover
- remote image optimizer
- shop metadataBase falls back to http://localhost:3000 for social images — SEO follow-up, not a redirect leak

To return to standalone mode, unset `THS_SITE_TOPOLOGY` and `NEXT_PUBLIC_THS_SITE_TOPOLOGY`, rebuild both apps, and restart them with standalone origins. Changing runtime environment variables alone does not replace compiled asset URLs. Standalone configs omit the marketing rewrites, shop asset prefix, image path, and allowed action origins. This script does not rehearse that rollback. The pre-M4 shop deployment remains the public front door.

Result: pass.
