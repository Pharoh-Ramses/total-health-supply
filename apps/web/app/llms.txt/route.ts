import { SITE_DEFAULT_DESCRIPTION, SITE_NAME } from "@/lib/seo/metadata";
import { getSiteUrl } from "@/lib/seo/site";

export const revalidate = 3600;

/** Plain-text site summary for AI crawlers and answer engines. */
export function GET(): Response {
  const site = getSiteUrl();
  const body = `# ${SITE_NAME}

> ${SITE_DEFAULT_DESCRIPTION}

${SITE_NAME} is a wholesale medical and surgical supply catalog for licensed clinics, ambulatory surgery centers, urgent care, laboratories, and care facilities. Product pages show SKU, pricing, and stock status for purchasing — not clinical advice.

## Primary pages

- [Home](${site}/): Catalog overview, practice solutions, and current promotions
- [Product catalog](${site}/products): Searchable SKU catalog
- [Categories](${site}/categories): Medical supply departments
- [Contact](${site}/contact): Customer care in Irvine, CA

## Practice solutions

- [Peptides & IV](${site}/peptides-iv-solutions)
- [Urgent care](${site}/urgent-care-solutions)
- [MedSPA](${site}/medspa-solutions)
- [OB/GYN](${site}/obgyn-solutions)
- [SUD clinics](${site}/sud-solutions)
- [Direct primary care](${site}/direct-primary-care-solutions)
- [Concierge medical](${site}/concierge-medical-solutions)
- [Laboratory](${site}/laboratory-solutions)
- [Assisted living](${site}/assisted-living-solutions)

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
