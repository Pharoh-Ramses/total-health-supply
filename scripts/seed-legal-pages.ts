import { config } from "dotenv";
import { createClient } from "next-sanity";

config({ path: ".env.local" });
config({ path: ".env" });

const WP_SITE = process.env.WOO_SITE_URL ?? "https://totalhealth.supply";

const LEGAL_PAGES = [
  {
    slug: "privacy-policy",
    wpSlug: "privacy-policy",
  },
  {
    slug: "fulfillment-policy-page",
    wpSlug: "fulfillment-policy-page",
  },
  {
    slug: "credit-program-terms-and-conditions",
    wpSlug: "credit-program-terms-and-conditions",
  },
] as const;

type WordPressPage = {
  title: { rendered: string };
  content: { rendered: string };
  slug: string;
};

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/g, "&")
    .replace(/&#8211;/g, "–")
    .replace(/&#8217;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/<[^>]+>/g, "")
    .trim();
}

async function fetchWordPressPage(slug: string): Promise<WordPressPage | null> {
  const response = await fetch(
    `${WP_SITE}/wp-json/wp/v2/pages?slug=${encodeURIComponent(slug)}`,
    { next: { revalidate: 0 } },
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch WordPress page "${slug}": ${response.status}`);
  }

  const pages = (await response.json()) as WordPressPage[];
  return pages[0] ?? null;
}

function createClientFromEnv() {
  const projectId = process.env.NEXT_PUBLIC_SANITY_PROJECT_ID;
  const dataset = process.env.NEXT_PUBLIC_SANITY_DATASET;
  const token = process.env.SANITY_API_WRITE_TOKEN;

  if (!projectId || !dataset || !token) {
    throw new Error(
      "Missing NEXT_PUBLIC_SANITY_PROJECT_ID, NEXT_PUBLIC_SANITY_DATASET, or SANITY_API_WRITE_TOKEN.",
    );
  }

  return createClient({
    projectId,
    dataset,
    apiVersion: "2024-01-01",
    token,
    useCdn: false,
  });
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const client = createClientFromEnv();

  for (const page of LEGAL_PAGES) {
    const wpPage = await fetchWordPressPage(page.wpSlug);
    if (!wpPage) {
      console.warn(`No WordPress page found for slug "${page.wpSlug}"`);
      continue;
    }

    const title = decodeEntities(wpPage.title.rendered);
    const document = {
      _id: `legalPage-${page.slug}`,
      _type: "legalPage" as const,
      title,
      slug: { _type: "slug" as const, current: page.slug },
      bodyHtml: wpPage.content.rendered,
      seo: {
        _type: "seo" as const,
        metaTitle: title,
      },
    };

    console.log(`Seeding ${page.slug} (${title}, ${document.bodyHtml.length} chars)`);

    if (dryRun) {
      continue;
    }

    await client.createOrReplace(document);
  }

  console.log(dryRun ? "Dry run complete." : "Legal pages seeded.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
