import { config } from "dotenv";
import { getPayload } from "payload";

import payloadConfig from "../payload.config";

config({ path: ".env.local" });
config({ path: ".env" });

const WP_SITE = process.env.WOO_SITE_URL ?? "[REDACTED]";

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

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const payload = await getPayload({ config: payloadConfig });

  for (const page of LEGAL_PAGES) {
    const wpPage = await fetchWordPressPage(page.wpSlug);
    if (!wpPage) {
      console.warn(`No WordPress page found for slug "${page.wpSlug}"`);
      continue;
    }

    const title = decodeEntities(wpPage.title.rendered);
    const data = {
      title,
      slug: page.slug,
      bodyHtml: wpPage.content.rendered,
      seo: {
        metaTitle: title,
      },
    };

    console.log(`Seeding ${page.slug} (${title}, ${data.bodyHtml.length} chars)`);

    if (dryRun) {
      continue;
    }

    const existing = await payload.find({
      collection: "legal-pages",
      where: { slug: { equals: page.slug } },
      limit: 1,
      depth: 0,
      pagination: false,
      select: { id: true },
    });

    if (existing.docs[0]) {
      await payload.update({
        collection: "legal-pages",
        id: existing.docs[0].id,
        data,
      });
    } else {
      await payload.create({
        collection: "legal-pages",
        data,
      });
    }
  }

  console.log(dryRun ? "Dry run complete." : "Legal pages seeded.");
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
