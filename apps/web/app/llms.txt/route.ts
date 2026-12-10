import { getLinkOrigins } from "@/lib/link-origins";

import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo/metadata";
import { getSiteUrl } from "@/lib/seo/site";

export const revalidate = 3600;

/** Plain-text site summary for AI crawlers and answer engines. */
export function GET(): Response {
  const site = getSiteUrl();
  const marketing = getLinkOrigins().marketing;
  const body = `# ${SITE_NAME}

> ${SITE_DEFAULT_DESCRIPTION}

${SITE_NAME} is a wholesale medical and surgical supply catalog for licensed clinics, ambulatory surgery centers, urgent care, laboratories, and care facilities. Product pages show SKU, pricing, and stock status for purchasing — not clinical advice. Prescription (Rx) products are for licensed practitioners only: their prices show only to signed-in practices with prescription access.

## Primary pages

- [Shop](${site}/): Search, catalog, categories, and cart
- [Product catalog](${site}/products): Searchable SKU catalog
- [Categories](${site}/categories): Medical supply departments
- [Contact](${marketing}/contact): Customer care in Irvine, CA

Practice information and policies are at ${marketing}.

## Search

Use ${site}/search?q={query} to look up products by name or SKU.
`;

  return new Response(body, {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
}
