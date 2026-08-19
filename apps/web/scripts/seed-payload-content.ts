import { readFile } from "node:fs/promises";
import path from "node:path";

import { config as loadEnv } from "dotenv";
import { getPayload, type Payload } from "payload";

import payloadConfig from "../payload.config";
import { defaultHomepageContent } from "../lib/payload/homepage-defaults";
import { defaultContactForm } from "../lib/payload/contact-form-defaults";
import { defaultPracticeSolutions } from "../lib/payload/practice-solution-defaults";
import { resetPayloadSchema } from "./reset-payload-schema";

loadEnv({ path: ".env.local", quiet: true });
loadEnv({ path: ".env", quiet: true });

const LEGAL_PAGE_SLUGS = [
  "privacy-policy",
  "fulfillment-policy-page",
  "credit-program-terms-and-conditions",
] as const;

type SluggedCollection = "legal-pages" | "practice-solutions";

async function upsertBySlug(
  payload: Payload,
  collection: SluggedCollection,
  slug: string,
  data: Record<string, unknown>,
): Promise<string> {
  const existing = await payload.find({
    collection,
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { slug: { equals: slug } },
  });
  const doc = existing.docs[0] as { id?: number | string } | undefined;

  if (doc?.id != null) {
    const updated = await payload.update({
      collection,
      id: doc.id,
      data,
      overrideAccess: true,
    });
    return String(updated.id);
  }

  const created = await payload.create({
    collection,
    data,
    overrideAccess: true,
  });
  return String(created.id);
}

async function seedHomepage(payload: Payload) {
  const defaults = defaultHomepageContent;

  await payload.updateGlobal({
    slug: "homepage",
    overrideAccess: true,
    data: {
      seo: {
        metaTitle: defaults.seo.metaTitle,
        metaDescription: defaults.seo.metaDescription,
        focusKeyword: defaults.seo.focusKeyword,
      },
      announcement: {
        enabled: defaults.announcement.enabled,
        text: defaults.announcement.text,
        ctaLabel: defaults.announcement.ctaLabel,
        ctaHref: defaults.announcement.ctaHref,
        dismissible: defaults.announcement.dismissible,
      },
      heroHeadline: defaults.heroHeadline,
      heroDescription: defaults.heroDescription,
      heroPromo: {
        enabled: defaults.heroPromo.enabled,
        eyebrow: defaults.heroPromo.eyebrow,
        headline: defaults.heroPromo.headline,
        description: defaults.heroPromo.description,
        ctaLabel: defaults.heroPromo.ctaLabel,
        ctaHref: defaults.heroPromo.ctaHref,
        emphasis: defaults.heroPromo.emphasis,
      },
      practiceNavHeadline: defaults.practiceNavHeadline,
      industrySegments: defaults.industrySegments,
      promotionsHeadline: defaults.promotionsHeadline,
      promotions: defaults.promotions.map((promo) => ({
        enabled: promo.enabled,
        eyebrow: promo.eyebrow,
        headline: promo.headline,
        description: promo.description,
        ctaLabel: promo.ctaLabel,
        ctaHref: promo.ctaHref,
        emphasis: promo.emphasis,
      })),
      trustHeadline: defaults.trustHeadline,
      trustStats: defaults.trustStats,
      bestSellers: [],
      testimonialsHeadline: defaults.testimonialsHeadline,
      testimonials: defaults.testimonials,
      partnersHeadline: defaults.partnersHeadline,
      partners: defaults.partners,
    },
  });

  console.log("Seeded homepage global.");
}

async function seedLegalPages(payload: Payload) {
  for (const slug of LEGAL_PAGE_SLUGS) {
    const basePath = path.join(process.cwd(), "content", "legal", slug);
    const [metaRaw, bodyHtml] = await Promise.all([
      readFile(`${basePath}.meta.json`, "utf8"),
      readFile(`${basePath}.html`, "utf8"),
    ]);
    const meta = JSON.parse(metaRaw) as { title: string; slug: string };

    await upsertBySlug(payload, "legal-pages", slug, {
      title: meta.title,
      slug: meta.slug,
      bodyHtml,
      seo: {
        metaTitle: meta.title,
      },
    });

    console.log(`Seeded legal page: ${slug}`);
  }
}

async function seedContactForm(payload: Payload) {
  const existing = await payload.find({
    collection: "forms",
    depth: 0,
    limit: 1,
    overrideAccess: true,
    where: { slug: { equals: defaultContactForm.slug } },
  });

  const doc = existing.docs[0] as { id?: number | string } | undefined;

  if (doc?.id != null) {
    await payload.update({
      collection: "forms",
      id: doc.id,
      data: defaultContactForm,
      overrideAccess: true,
    });
    console.log("Updated contact form.");
    return;
  }

  await payload.create({
    collection: "forms",
    data: defaultContactForm,
    overrideAccess: true,
  });
  console.log("Seeded contact form.");
}

async function getCategoryIdsBySlug(
  payload: Payload,
  slugs: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(slugs.filter(Boolean))];
  const map = new Map<string, string>();
  if (unique.length === 0) return map;

  const result = await payload.find({
    collection: "product-categories",
    depth: 0,
    limit: unique.length,
    overrideAccess: true,
    pagination: false,
    select: { slug: true },
    where: { slug: { in: unique } },
  });

  for (const doc of result.docs) {
    const slug =
      typeof doc === "object" &&
      doc !== null &&
      "slug" in doc &&
      typeof doc.slug === "string"
        ? doc.slug
        : null;
    const id =
      typeof doc === "object" && doc !== null && "id" in doc && doc.id != null
        ? String(doc.id)
        : null;
    if (slug && id) map.set(slug, id);
  }

  return map;
}

async function seedPracticeSolutions(payload: Payload) {
  const categoryIdsBySlug = await getCategoryIdsBySlug(
    payload,
    defaultPracticeSolutions.flatMap((page) =>
      page.productCollections
        .map((collection) => collection.categorySlug)
        .filter((slug): slug is string => Boolean(slug)),
    ),
  );

  for (const [index, page] of defaultPracticeSolutions.entries()) {
    await upsertBySlug(payload, "practice-solutions", page.slug, {
      title: page.title,
      slug: page.slug,
      eyebrow: page.eyebrow,
      headline: page.headline,
      description: page.description,
      // Explicit empty group clears prior CTA values on re-seed (null/undefined would leave DB values).
      primaryCta: page.primaryCta ?? { label: null, href: null },
      secondaryCta: page.secondaryCta ?? { label: null, href: null },
      whoItsForHeadline: page.whoItsForHeadline,
      whoItsFor: page.whoItsFor,
      benefitsHeadline: page.benefitsHeadline,
      benefits: page.benefits,
      kitsHeadline: page.kitsHeadline,
      kits: page.kits.map((kit) => ({
        title: kit.title,
        description: kit.description,
        products: [],
      })),
      productsHeadline: page.productsHeadline,
      productCollections: page.productCollections.map((collection) => {
        const categoryId = collection.categorySlug
          ? categoryIdsBySlug.get(collection.categorySlug)
          : undefined;
        if (collection.categorySlug && !categoryId) {
          console.warn(
            `No product category found for slug "${collection.categorySlug}" on ${page.slug}/${collection._key}`,
          );
        }
        return {
          key: collection._key,
          title: collection.title,
          category: categoryId ?? null,
          products: [],
        };
      }),
      featuredProducts: [],
      faqsHeadline: page.faqsHeadline,
      faqs: page.faqs,
      testimonialsHeadline: page.testimonialsHeadline,
      testimonials: page.testimonials,
      seo: {
        metaTitle: page.seoTitle ?? page.title,
        metaDescription: page.seoDescription,
        focusKeyword: page.seoFocusKeyword ?? undefined,
      },
      sortOrder: index,
    });

    console.log(`Seeded practice solution: ${page.slug}`);
  }
}

async function main() {
  if (process.argv.includes("--fresh")) {
    await resetPayloadSchema();
  }

  const payload = await getPayload({ config: payloadConfig });

  try {
    await seedHomepage(payload);
    await seedLegalPages(payload);
    await seedContactForm(payload);
    await seedPracticeSolutions(payload);

    console.log("Payload content seed complete.");
  } finally {
    // Close adapters/pool; pg handles may still keep the event loop alive.
    try {
      await payload.destroy();
    } catch (error) {
      console.warn("[seed] destroy() warning:", error);
    }
  }
}

main()
  .then(() => {
    // Force exit: open Postgres pool handles / Payload init keep the event
    // loop alive after seed work finishes (same issue as payload:migrate).
    process.exit(0);
  })
  .catch((error) => {
    if (
      error &&
      typeof error === "object" &&
      "payloadInitError" in error &&
      error.payloadInitError
    ) {
      console.error(
        "\nPayload could not sync its schema. The database has stale payload_* tables from a partial migration.",
      );
      console.error("Run: bun run payload:seed:fresh\n");
    }

    console.error(error);
    process.exit(1);
  });
