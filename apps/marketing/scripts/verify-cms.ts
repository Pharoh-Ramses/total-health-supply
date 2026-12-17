import { marketingPracticePages, marketingPolicyPages } from "@ths/site-routing";
import { stegaClean } from "next-sanity";
import { stegaEncodeSourceMap, type ContentSourceMap } from "@sanity/client/stega";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate, parse } from "groq-js";

import { policyHtmlToPortableText } from "../lib/cms/html-policy";
import { stableKey } from "../lib/cms/ids";
import { decideImportDelete, decideImportWrite } from "../lib/cms/import-decide";
import {
  SYNTHETIC_FAQ_ANSWER,
  SYNTHETIC_SLUG,
  planContentImport,
} from "../lib/cms/import-plan";
import {
  paintPracticeDirectory,
  publicPracticeLinks,
  resolvePracticeDirectory,
} from "../lib/cms/directory";
import {
  paintIntakeFormSection,
  resolveIntakeFormSection,
} from "../lib/cms/intake-form-section";
import { publicIndexEntries } from "../lib/cms/index-model";
import { hrefForLink } from "../lib/cms/links";
import { assertSingleLeadingHero } from "../lib/cms/paths";
import { groupBrowseRuns } from "../lib/cms/section-runs";
import { sanityImageUrl } from "../lib/cms/images";
import { PAGE_BY_PATH_QUERY, PUBLISHED_INDEX_QUERY } from "../lib/cms/queries";
import { uniqueSlugMessage } from "../sanity/schemaTypes/index";
import { visiblePlainText } from "../lib/cms/portable-text";
import { previewRedirectPath } from "../lib/cms/preview-path";
import { assessRevalidateRequest } from "../lib/cms/revalidate-request";
import type { PublishedIndex } from "../lib/cms/types";
import { defaultHomepageContent } from "../lib/content/homepage-defaults";
import { defaultPracticeSolutions } from "../lib/content/practice-solution-defaults";
import { defaultMarketingOrigin, marketingCanonical } from "../lib/origins";
import { studioUrl } from "../sanity/project";
import { marketingSitemap } from "../lib/seo/marketing-index";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const legalDir = path.join(appRoot, "content", "legal");
const policies = readdirSync(legalDir)
  .filter((name) => name.endsWith(".meta.json"))
  .sort()
  .map((name) => {
    const meta = JSON.parse(readFileSync(path.join(legalDir, name), "utf8")) as {
      title: string;
      slug: string;
    };
    const html = readFileSync(path.join(legalDir, `${meta.slug}.html`), "utf8");
    return { slug: meta.slug, title: meta.title, html };
  });

assert.equal(policies.length, 3);

const unmatchedClose = policyHtmlToPortableText("<p><em>Before</strong> after</em></p>");
assert.equal(unmatchedClose.blocks.flatMap((block) => block.children).every((span) => span.marks.includes("em")), true);

const injected = policyHtmlToPortableText(
  "<div data-widget_type=\"text-editor.default\"><p>Allowed</p><script>no</script><iframe src=\"https://evil.example\"></iframe></div>",
);
assert.deepEqual(injected.unsupported, ["iframe", "script"]);
assert.equal(injected.blocks.some((block) => JSON.stringify(block).includes("Allowed")), true);
assert.equal(JSON.stringify(injected.blocks).includes("evil.example"), false);

const plan = planContentImport({
  homepage: defaultHomepageContent,
  practices: defaultPracticeSolutions,
  policies,
  assets: [
    { path: "/images/practices/urgent-care-solutions.jpg", sha1: "abc" },
    { path: "https://images.unsplash.com/example", remote: true },
  ],
});
const again = planContentImport({
  homepage: defaultHomepageContent,
  practices: defaultPracticeSolutions,
  policies,
  assets: [
    { path: "/images/practices/urgent-care-solutions.jpg", sha1: "abc" },
    { path: "https://images.unsplash.com/example", remote: true },
  ],
});
assert.deepEqual(
  plan.documents.map((document) => [document.publishedId, document.sourceHash, document.publish]),
  again.documents.map((document) => [document.publishedId, document.sourceHash, document.publish]),
);

const byType = (type: string) => plan.documents.filter((document) => document.type === type);
assert.equal(byType("homePage").length, 1);
assert.equal(byType("homePage")[0]?.publish, false);
assert.equal(byType("practicePage").length, 9);
assert.equal(byType("practicePage").every((document) => !document.publish), true);
assert.equal(byType("policyPage").length, 3);
assert.equal(byType("policyPage").every((document) => !document.publish), true);
assert.equal(byType("landingPage").length, 1);
assert.equal(byType("landingPage")[0]?.publish, true);
assert.equal(byType("testimonial").length >= 6, true);
assert.equal(byType("testimonial").every((document) => !document.publish), true);
assert.equal(byType("partner").length, 3);
assert.equal(byType("partner").every((document) => !document.publish), true);
assert.equal(byType("siteSettings")[0]?.publish, false);
assert.equal(
  byType("siteSettings")[0]?.issues.some((issue) => issue.includes("price")),
  true,
);
assert.equal(JSON.stringify(byType("landingPage")[0]?.document).includes(SYNTHETIC_FAQ_ANSWER), true);
assert.equal(JSON.stringify(byType("landingPage")[0]?.document).includes(SYNTHETIC_SLUG), true);
assert.equal(
  byType("homePage")[0]?.issues.some((issue) => issue.includes("promotions")),
  true,
);
for (const policy of byType("policyPage")) {
  const sections = policy.document.sections as Array<{ _type: string; body?: unknown[] }>;
  const body = sections.find((section) => section._type === "richText")?.body ?? [];
  assert.equal(body.length > 0, true, policy.sourcePath);
}
for (const document of plan.documents) {
  assert.equal(document.publishedId.includes("."), false, "Published IDs must stay in Sanity's anonymously readable root path.");
  assert.equal(document.draftId, `drafts.${document.publishedId}`);
}
assert.equal(plan.assets.some((asset) => asset.action === "skip-remote"), true);
assert.equal(plan.assets.some((asset) => asset.action === "reuse-or-upload" && asset.sha1 === "abc"), true);

const synthetic = byType("landingPage")[0];
assert.ok(synthetic);
const importedDocument = {
  _id: synthetic.publishedId,
  _rev: "receipt-revision",
  provenance: { sourceHash: synthetic.sourceHash },
};
const cleanupInput = {
  publishedId: synthetic.publishedId,
  sourceHash: synthetic.sourceHash,
  published: importedDocument,
  draft: null,
};
assert.equal(
  decideImportDelete({ ...cleanupInput, expectedRevision: undefined }).action,
  "conflict",
);
assert.equal(
  decideImportDelete({
    ...cleanupInput,
    expectedRevision: "receipt-revision",
    published: { ...importedDocument, _rev: "editor-published-revision" },
  }).action,
  "conflict",
);
assert.equal(
  decideImportDelete({
    ...cleanupInput,
    expectedRevision: "receipt-revision",
    draft: { ...importedDocument, _id: synthetic.draftId, _rev: "editor-draft-revision" },
  }).action,
  "conflict",
);
const approvedCleanup = decideImportDelete({
  ...cleanupInput,
  expectedRevision: "receipt-revision",
});
assert.equal(approvedCleanup.action, "delete");
if (approvedCleanup.action === "delete") {
  const [guard, deletion] = approvedCleanup.mutations;
  assert.equal("patch" in guard && guard.patch.ifRevisionID, "receipt-revision");
  assert.deepEqual(deletion, { delete: { id: synthetic.publishedId } });
}
assert.deepEqual(
  decideImportWrite({
    publishedId: synthetic.publishedId,
    draftId: synthetic.draftId,
    publish: true,
    sourceHash: synthetic.sourceHash,
    published: null,
    draft: null,
  }),
  { action: "create", id: synthetic.publishedId },
);
assert.deepEqual(
  decideImportWrite({
    publishedId: synthetic.publishedId,
    draftId: synthetic.draftId,
    publish: true,
    sourceHash: synthetic.sourceHash,
    published: { _id: synthetic.publishedId, _rev: "rev1", provenance: { sourceHash: synthetic.sourceHash } },
    draft: null,
  }).action,
  "skip",
);
assert.equal(
  decideImportWrite({
    publishedId: synthetic.publishedId,
    draftId: synthetic.draftId,
    publish: false,
    sourceHash: "different",
    published: null,
    draft: { _id: synthetic.draftId, _rev: "rev2", provenance: { sourceHash: "old" } },
  }).action,
  "conflict",
);
assert.deepEqual(
  decideImportWrite({
    publishedId: synthetic.publishedId,
    draftId: synthetic.draftId,
    publish: false,
    sourceHash: "different",
    published: null,
    draft: { _id: synthetic.draftId, _rev: "rev2", provenance: { sourceHash: "old" } },
    expectedRevision: "rev2",
  }),
  { action: "update", id: synthetic.draftId, rev: "rev2" },
);

assert.equal(previewRedirectPath("/m2-editor-preview"), "/m2-editor-preview");
assert.equal(previewRedirectPath("/"), "/");
assert.equal(previewRedirectPath("/contact"), null);
assert.equal(previewRedirectPath("https://evil.example"), null);
assert.equal(previewRedirectPath("//evil.example"), null);
assert.equal(previewRedirectPath("/m2-editor-preview?next=/admin"), null);
assert.equal(
  previewRedirectPath("/m2-editor-preview?sanity-preview-perspective=drafts"),
  "/m2-editor-preview",
);
assert.equal(
  previewRedirectPath(
    "/m2-editor-preview?sanity-preview-perspective=drafts&sanity-preview-secret=hidden",
  ),
  null,
);
assert.equal(
  previewRedirectPath("/m2-editor-preview?sanity-preview-perspective=drafts&next=/admin"),
  null,
);
assert.equal(assertSingleLeadingHero([{ _type: "benefits" }, { _type: "hero" }]), "The hero section must be first.");
assert.equal(assertSingleLeadingHero([{ _type: "hero" }]), null);

const missingSecret = assessRevalidateRequest({
  secretConfigured: false,
  signatureValid: null,
  projectId: "ls1p5cep",
  dataset: "development",
});
assert.equal(missingSecret.ok, false);
if (!missingSecret.ok) assert.equal(missingSecret.status, 503);
const badSignature = assessRevalidateRequest({
  secretConfigured: true,
  signatureValid: false,
  projectId: "ls1p5cep",
  dataset: "development",
});
assert.equal(badSignature.ok, false);
if (!badSignature.ok) assert.equal(badSignature.status, 401);
const wrongProject = assessRevalidateRequest({
  secretConfigured: true,
  signatureValid: true,
  projectId: "other",
  dataset: "development",
});
assert.equal(wrongProject.ok, false);
if (!wrongProject.ok) assert.equal(wrongProject.status, 400);
assert.equal(assessRevalidateRequest({
  secretConfigured: true,
  signatureValid: true,
  projectId: "ls1p5cep",
  dataset: "development",
}).ok, true);

assert.equal(
  hrefForLink({
    label: "Contact",
    destination: "contact",
    shopPath: null,
    href: null,
    email: null,
    phone: null,
    page: null,
  }),
  "/contact",
);
assert.equal(
  hrefForLink({
    label: "Request pricing",
    destination: "quote",
    shopPath: null,
    href: null,
    email: null,
    phone: null,
    page: null,
  }),
  "/request-a-quote",
);
assert.equal(
  hrefForLink({
    label: "Individual supplies",
    destination: "individual",
    shopPath: null,
    href: null,
    email: null,
    phone: null,
    page: null,
  }),
  "/individual-supplies",
);
assert.equal(
  hrefForLink({
    label: "Credit application",
    destination: "creditApplication",
    shopPath: null,
    href: null,
    email: null,
    phone: null,
    page: null,
  }),
  "/credit-application",
);
assert.equal(
  hrefForLink({
    label: "Away",
    destination: "external",
    shopPath: null,
    href: "javascript:alert(1)",
    email: null,
    phone: null,
    page: null,
  }),
  null,
);

const answer = visiblePlainText([
  {
    _type: "block",
    children: [{ _type: "span", text: SYNTHETIC_FAQ_ANSWER }],
  },
]);
assert.equal(answer, SYNTHETIC_FAQ_ANSWER);

const index = {
  settings: null,
  home: {
    _id: "homePage",
    title: "Home",
    noIndex: false,
    _updatedAt: "2026-01-01T00:00:00.000Z",
  },
  pages: [
    {
      _id: "synthetic",
      _type: "landingPage",
      title: "Synthetic editor preview",
      slug: SYNTHETIC_SLUG,
      directoryLabel: null,
      directoryOrder: null,
      noIndex: true,
      _updatedAt: "2026-01-01T00:00:00.000Z",
    },
    {
      _id: "practice",
      _type: "practicePage",
      title: "Urgent Care Solutions",
      slug: "urgent-care-solutions",
      directoryLabel: "Urgent care",
      directoryOrder: 1,
      noIndex: false,
      _updatedAt: "2026-01-02T00:00:00.000Z",
    },
    {
      _id: "cms-quote",
      _type: "landingPage",
      title: "CMS quote",
      slug: "request-a-quote",
      directoryLabel: null,
      directoryOrder: null,
      noIndex: false,
      _updatedAt: "2026-01-03T00:00:00.000Z",
    },
  ],
} as PublishedIndex;
const indexed = publicIndexEntries(index);
const urls = marketingSitemap(defaultMarketingOrigin, indexed).map((entry) => entry.url);
assert.deepEqual(urls, [
  defaultMarketingOrigin,
  marketingCanonical("/urgent-care-solutions", defaultMarketingOrigin),
  ...marketingPracticePages.filter(({ slug }) => slug !== "urgent-care-solutions").map(({ slug }) => marketingCanonical(`/${slug}`, defaultMarketingOrigin)),
  ...marketingPolicyPages.map(({ slug }) => marketingCanonical(`/${slug}`, defaultMarketingOrigin)),
  marketingCanonical("/contact", defaultMarketingOrigin),
  marketingCanonical("/request-a-quote", defaultMarketingOrigin),
  marketingCanonical("/how-ordering-works", defaultMarketingOrigin),
  marketingCanonical("/individual-supplies", defaultMarketingOrigin),
  marketingCanonical("/credit-application", defaultMarketingOrigin),
]);
assert.equal(indexed.filter((entry) => entry.path === "/request-a-quote").length, 1);
assert.equal(indexed.find((entry) => entry.path === "/request-a-quote")?.title, "Request pricing");
assert.equal(indexed.find((entry) => entry.path === "/request-a-quote")?.kind, "quote");
assert.equal(indexed.find((entry) => entry.path === "/individual-supplies")?.title, "Individual supplies");
assert.equal(indexed.find((entry) => entry.path === "/individual-supplies")?.kind, "individual");
assert.equal(indexed.find((entry) => entry.path === "/credit-application")?.title, "Credit application");
assert.equal(indexed.find((entry) => entry.path === "/credit-application")?.kind, "credit");
assert.equal(urls.some((url) => url.includes(SYNTHETIC_SLUG)), false);

const directoryIndex = {
  settings: null,
  home: index.home,
  pages: [
    {
      _id: "practice-b",
      _type: "practicePage",
      title: "B Care Solutions",
      slug: "b-care",
      directoryLabel: "B care",
      directoryOrder: 2,
      noIndex: false,
      heroImage: null,
      _updatedAt: "2026-01-02T00:00:00.000Z",
    },
    {
      _id: "practice-a",
      _type: "practicePage",
      title: "A Care Solutions",
      slug: "a-care",
      directoryLabel: "A care",
      directoryOrder: 1,
      noIndex: false,
      heroImage: null,
      _updatedAt: "2026-01-03T00:00:00.000Z",
    },
    {
      _id: "practice-hidden",
      _type: "practicePage",
      title: "Hidden Care Solutions",
      slug: "hidden-care",
      directoryLabel: "Hidden care",
      directoryOrder: 0,
      noIndex: true,
      heroImage: null,
      _updatedAt: "2026-01-04T00:00:00.000Z",
    },
    {
      _id: "policy",
      _type: "policyPage",
      title: "Privacy",
      slug: "privacy-policy",
      directoryLabel: null,
      directoryOrder: null,
      noIndex: false,
      heroImage: null,
      _updatedAt: "2026-01-05T00:00:00.000Z",
    },
  ],
} satisfies PublishedIndex;

const practiceA = {
  _id: "practice-a",
  title: "A Care Solutions",
  slug: "a-care",
  directoryLabel: "A care",
  directoryOrder: 1,
};
const practiceB = {
  _id: "practice-b",
  title: "B Care Solutions",
  slug: "b-care",
  directoryLabel: "B care",
  directoryOrder: 2,
};
const practiceHidden = {
  _id: "practice-hidden",
  title: "Hidden Care Solutions",
  slug: "hidden-care",
  directoryLabel: "Hidden care",
  directoryOrder: 0,
};

const publishedDirectory = resolvePracticeDirectory(
  { mode: "published", practices: [practiceHidden, practiceA] },
  directoryIndex,
);
assert.deepEqual(
  publishedDirectory.links.map((link) => link.href),
  ["/b-care", "/a-care", ...marketingPracticePages.map(({ slug }) => `/${slug}`)],
  "published directory lists every public practice in index order",
);
assert.deepEqual(publishedDirectory.omitted, []);
assert.deepEqual(
  publishedDirectory.links.map((link) => link.label),
  ["B care", "A care", ...marketingPracticePages.map(({ title }) => title)],
);

const selectedDirectory = resolvePracticeDirectory(
  {
    mode: "selected",
    practices: [practiceA, practiceHidden, practiceB, practiceA],
  },
  directoryIndex,
);
assert.deepEqual(
  selectedDirectory.links.map((link) => ({ href: link.href, label: link.label })),
  [
    { href: "/a-care", label: "A care" },
    { href: "/b-care", label: "B care" },
  ],
  "selected directory keeps authored order and only public destinations",
);
assert.deepEqual(selectedDirectory.omitted, ["Hidden care"]);

const secondPublished = resolvePracticeDirectory(
  { mode: "published", practices: null },
  directoryIndex,
);
assert.deepEqual(
  [publishedDirectory.links.map((link) => link.href), secondPublished.links.map((link) => link.href)],
  [
    ["/b-care", "/a-care", ...marketingPracticePages.map(({ slug }) => `/${slug}`)],
    ["/b-care", "/a-care", ...marketingPracticePages.map(({ slug }) => `/${slug}`)],
  ],
  "each practice directory resolves on its own",
);

const emptyDirectory = resolvePracticeDirectory(
  { mode: "published", practices: null },
  { settings: null, home: null, pages: [] },
);
assert.deepEqual(emptyDirectory.links.map((link) => link.href), marketingPracticePages.map(({ slug }) => `/${slug}`));
assert.equal(
  paintPracticeDirectory(0, false),
  false,
  "an empty public directory does not paint a frame",
);
assert.equal(paintPracticeDirectory(0, true), true, "draft still explains an empty directory");
assert.equal(paintPracticeDirectory(publishedDirectory.links.length, false), true);

const indexedWithHeroes = (await (
  await evaluate(parse(PUBLISHED_INDEX_QUERY), {
    dataset: [
      { _id: "image-abc123-1280x854-jpg", _type: "sanity.imageAsset" },
      {
        _id: "practice-photo",
        _type: "practicePage",
        title: "Photo Care Solutions",
        slug: { current: "photo-care" },
        directoryLabel: "Photo care",
        directoryOrder: 1,
        sections: [
          {
            _key: "hero",
            _type: "hero",
            heading: "Photo care",
            image: { alt: "Exam room", asset: { _ref: "image-abc123-1280x854-jpg" } },
          },
          { _key: "faq", _type: "faq", heading: "Questions", items: [] },
        ],
      },
      {
        _id: "practice-plain",
        _type: "practicePage",
        title: "Plain Care Solutions",
        slug: { current: "plain-care" },
        directoryLabel: "Plain care",
        directoryOrder: 2,
        sections: [{ _key: "hero", _type: "hero", heading: "Plain care" }],
      },
    ],
  })
).get()) as PublishedIndex;
const heroDirectory = resolvePracticeDirectory(
  { mode: "published", practices: null },
  indexedWithHeroes,
);
const cardImage = (href: string) =>
  sanityImageUrl(heroDirectory.links.find((link) => link.href === href)?.image);
assert.match(
  cardImage("/photo-care") ?? "",
  /\/abc123-1280x854\.jpg\?/,
  "a directory card shows the practice page's hero image",
);
assert.equal(cardImage("/plain-care"), null, "a practice without a hero image has no card image");
const selectedHeroDirectory = resolvePracticeDirectory(
  {
    mode: "selected",
    practices: [
      {
        _id: "practice-photo",
        title: "Photo Care Solutions",
        slug: "photo-care",
        directoryLabel: "Photo care",
        directoryOrder: 1,
      },
    ],
  },
  indexedWithHeroes,
);
assert.equal(
  sanityImageUrl(selectedHeroDirectory.links[0]?.image),
  cardImage("/photo-care"),
  "a selected directory keeps the hero image of each chosen practice",
);

type RunFixture = { _key: string; categoryOnly: boolean };
const sectionRuns = groupBrowseRuns(
  [
    { _key: "hero", categoryOnly: false },
    { _key: "gloves", categoryOnly: true },
    { _key: "gauze", categoryOnly: true },
    { _key: "faq", categoryOnly: false },
    { _key: "sharps", categoryOnly: true },
  ] satisfies RunFixture[],
  (section): section is RunFixture & { categoryOnly: true } => section.categoryOnly,
);
assert.deepEqual(
  sectionRuns.map((run) =>
    run.kind === "single" ? run.section._key : run.sections.map((section) => section._key),
  ),
  ["hero", ["gloves", "gauze"], "faq", ["sharps"]],
  "adjacent category-only collections share one browse grid in page order",
);

function encodeCmsField(value: string, field: string, force = false): string {
  const sourcePath = `$['${field}']`;
  const sourceMap: ContentSourceMap = {
    documents: [{ _id: "homePage", _type: "homePage" }],
    paths: [sourcePath],
    mappings: {
      [sourcePath]: {
        type: "value",
        source: { type: "documentValue", document: 0, path: 0 },
      },
    },
  };
  const encoded = stegaEncodeSourceMap({ [field]: value }, sourceMap, {
    enabled: true,
    studioUrl,
    ...(force ? { filter: () => true } : {}),
  });
  const fieldValue = encoded[field];
  if (typeof fieldValue !== "string") {
    throw new Error(`encoder did not return a string for ${field}`);
  }
  return fieldValue;
}

const queriedDirectory = await evaluate(parse(PAGE_BY_PATH_QUERY), {
  dataset: [
    {
      _id: "homePage",
      _type: "homePage",
      title: "Home",
      sections: [
        {
          _key: "dir",
          _type: "practiceDirectory",
          heading: "Practices",
          mode: "published",
          practices: [],
        },
      ],
    },
  ],
  params: { path: "/", slug: "" },
});
const queriedJson = JSON.stringify(await queriedDirectory.get());
assert.equal(
  queriedJson.includes('"mode":"published"'),
  true,
  "the page query returns the stored directory mode with no runtime check",
);

const stegaPublishedMode = encodeCmsField("published", "mode");
const stegaSelectedMode = encodeCmsField("selected", "mode");
const stegaVariant = encodeCmsField("benefit", "variant");
assert.notEqual(stegaPublishedMode, "published", "the client encodes directory mode");
assert.equal(stegaClean(stegaPublishedMode), "published");
assert.notEqual(stegaSelectedMode, "selected");
assert.equal(stegaVariant, "benefit", "the client leaves variant unencoded");

const stegaPublished = resolvePracticeDirectory(
  { mode: stegaPublishedMode, practices: [practiceHidden, practiceA] },
  directoryIndex,
);
assert.equal(
  stegaPublished.links.length,
  publishedDirectory.links.length,
  "a stega published directory still has links",
);
assert.equal(stegaPublished.mode, "published");
assert.deepEqual(
  stegaPublished.links.map((link) => link.href),
  publishedDirectory.links.map((link) => link.href),
  "stega published mode lists the same public practices",
);

const stegaSelected = resolvePracticeDirectory(
  {
    mode: stegaSelectedMode,
    practices: [
      { ...practiceA, directoryLabel: encodeCmsField(practiceA.directoryLabel, "directoryLabel") },
      practiceHidden,
    ],
  },
  directoryIndex,
);
assert.equal(stegaSelected.mode, "selected");
assert.equal(stegaSelected.links.length, 1, "a stega selected directory still has links");
assert.deepEqual(
  stegaSelected.links.map((link) => ({ href: link.href, label: link.label })),
  [{ href: "/a-care", label: "A care" }],
  "stega selected mode keeps the public selection and its label",
);
assert.deepEqual(stegaSelected.omitted, ["Hidden care"]);

const defaultDirectory = resolvePracticeDirectory(
  { mode: null, practices: [practiceA] },
  directoryIndex,
);
assert.equal(defaultDirectory.mode, "published");
assert.deepEqual(
  defaultDirectory.links.map((link) => link.href),
  publishedDirectory.links.map((link) => link.href),
  "a missing mode uses the schema initial value published",
);

const blankDirectory = resolvePracticeDirectory({ mode: "  ", practices: null }, directoryIndex);
assert.equal(blankDirectory.mode, "published");
assert.deepEqual(
  blankDirectory.links.map((link) => link.href),
  publishedDirectory.links.map((link) => link.href),
  "a blank mode uses the schema initial value published",
);

const malformedDirectory = resolvePracticeDirectory(
  { mode: "not-a-mode", practices: [practiceA] },
  directoryIndex,
);
assert.equal(malformedDirectory.mode, "published");
assert.equal(
  malformedDirectory.links.length,
  publishedDirectory.links.length,
  "a mode outside the schema list still returns a directory model",
);
assert.deepEqual(
  malformedDirectory.links.map((link) => link.href),
  publishedDirectory.links.map((link) => link.href),
  "a mode outside the schema list uses the published initial value",
);
assert.deepEqual(malformedDirectory.omitted, []);

assert.deepEqual(
  publicPracticeLinks(directoryIndex).map((link) => link.href),
  ["/b-care", "/a-care", ...marketingPracticePages.map(({ slug }) => `/${slug}`)],
  "footer care links are the public practice index",
);

const queriedIntakePage = (await (
  await evaluate(parse(PAGE_BY_PATH_QUERY), {
    dataset: [
      {
        _id: "practice-urgent",
        _type: "practicePage",
        title: "Urgent Care Solutions",
        slug: { current: "urgent-care-solutions" },
        directoryLabel: "Urgent care",
        sections: [
          {
            _key: "hero-1",
            _type: "hero",
            heading: "Urgent care",
          },
          {
            _key: "intake-1",
            _type: "intakeForm",
            formKind: "quote",
            eyebrow: "Pricing desk",
            heading: "Request clinic pricing",
            intro: "Send your recurring supply list.",
            highlights: ["Dedicated account rep", "Volume pricing options"],
            layout: "split",
            campaign: "q2-urgent-care",
            practiceContext: "Urgent care clinics",
            productContext: "Exam gloves",
          },
        ],
      },
    ],
    params: { path: "/urgent-care-solutions", slug: "urgent-care-solutions" },
  })
).get()) as {
  page: {
    sections: Array<Record<string, unknown>>;
  } | null;
};
const queriedIntake = queriedIntakePage.page?.sections.find(
  (section) => section._type === "intakeForm",
);
assert.deepEqual(queriedIntake, {
  _key: "intake-1",
  _type: "intakeForm",
  formKind: "quote",
  eyebrow: "Pricing desk",
  heading: "Request clinic pricing",
  intro: "Send your recurring supply list.",
  highlights: ["Dedicated account rep", "Volume pricing options"],
  layout: "split",
  campaign: "q2-urgent-care",
  practiceContext: "Urgent care clinics",
  productContext: "Exam gloves",
});

const stegaFormKind = encodeCmsField("quote", "formKind");
const stegaLayout = encodeCmsField("stacked", "layout", true);
const stegaCampaign = encodeCmsField("spring-promo", "campaign");
const stegaPracticeContext = encodeCmsField("Custom Practice", "practiceContext");
const stegaProductContext = encodeCmsField("Nitrile Gloves", "productContext");
const stegaHighlight = encodeCmsField("Direct care desk", "highlights");
assert.notEqual(stegaFormKind, "quote");
assert.notEqual(stegaLayout, "stacked");
assert.notEqual(stegaCampaign, "spring-promo");
assert.notEqual(stegaPracticeContext, "Custom Practice");
assert.notEqual(stegaProductContext, "Nitrile Gloves");
assert.notEqual(stegaHighlight, "Direct care desk");

const resolvedStegaQuote = resolveIntakeFormSection(
  {
    formKind: stegaFormKind,
    layout: stegaLayout,
    campaign: stegaCampaign,
    practiceContext: stegaPracticeContext,
    productContext: stegaProductContext,
    highlights: ["   ", stegaHighlight, ""],
  },
  { _type: "practicePage", title: "Urgent Care Solutions", directoryLabel: "Urgent care" },
  "/urgent-care-solutions",
);
assert.deepEqual(resolvedStegaQuote, {
  ok: true,
  formKind: "quote",
  layout: "stacked",
  sourcePath: "/urgent-care-solutions",
  campaign: "spring-promo",
  practiceContext: "Custom Practice",
  productContext: "Nitrile Gloves",
  highlights: ["Direct care desk"],
});

const resolvedDerivedPractice = resolveIntakeFormSection(
  {
    formKind: "quote",
    layout: null,
    campaign: "  ",
    practiceContext: "  ",
    productContext: null,
    highlights: null,
  },
  {
    _type: "practicePage",
    title: "Urgent Care Solutions",
    directoryLabel: encodeCmsField("Urgent care", "directoryLabel"),
  },
  "/urgent-care-solutions",
);
assert.deepEqual(resolvedDerivedPractice, {
  ok: true,
  formKind: "quote",
  layout: "split",
  sourcePath: "/urgent-care-solutions",
  practiceContext: "Urgent care",
  highlights: [],
});

const resolvedDerivedTitleFallback = resolveIntakeFormSection(
  { formKind: "quote" },
  { _type: "practicePage", title: "Laboratory Solutions", directoryLabel: "  " },
  "/laboratory-solutions",
);
assert.equal(resolvedDerivedTitleFallback.ok, true);
if (resolvedDerivedTitleFallback.ok) {
  assert.equal(resolvedDerivedTitleFallback.practiceContext, "Laboratory Solutions");
}

const resolvedContactOnPractice = resolveIntakeFormSection(
  {
    formKind: "contact",
    practiceContext: "Should not carry over",
    productContext: "Should not carry over",
  },
  { _type: "practicePage", title: "Urgent Care Solutions", directoryLabel: "Urgent care" },
  "/urgent-care-solutions",
);
assert.equal(resolvedContactOnPractice.ok, true);
if (resolvedContactOnPractice.ok) {
  assert.equal(resolvedContactOnPractice.practiceContext, undefined);
  assert.equal(resolvedContactOnPractice.productContext, undefined);
  assert.equal(resolvedContactOnPractice.layout, "split");
}

const resolvedCreditDefault = resolveIntakeFormSection(
  { formKind: "credit_application", layout: "not-a-layout" },
  { _type: "landingPage", title: "Open an account" },
  "/open-an-account",
);
assert.equal(resolvedCreditDefault.ok, true);
if (resolvedCreditDefault.ok) {
  assert.equal(resolvedCreditDefault.layout, "stacked");
}

const resolvedIndividualDefault = resolveIntakeFormSection(
  { formKind: "individual", layout: undefined },
  { _type: "homePage", title: "Home" },
  "/",
);
assert.equal(resolvedIndividualDefault.ok, true);
if (resolvedIndividualDefault.ok) {
  assert.equal(resolvedIndividualDefault.layout, "split");
}

const missingKind = resolveIntakeFormSection(
  { formKind: null },
  { _type: "homePage", title: "Home" },
  "/",
);
assert.deepEqual(missingKind, { ok: false, reason: "Select a form type in Sanity Studio." });
const invalidKind = resolveIntakeFormSection(
  { formKind: "not_a_form" },
  { _type: "homePage", title: "Home" },
  "/",
);
assert.deepEqual(invalidKind, { ok: false, reason: "Select a form type in Sanity Studio." });
assert.equal(paintIntakeFormSection(false, false), false);
assert.equal(paintIntakeFormSection(false, true), true);
assert.equal(paintIntakeFormSection(true, false), true);
assert.equal(paintIntakeFormSection(true, true), true);

const homeDoc = byType("homePage")[0];
assert.ok(homeDoc);
const homeSections = homeDoc.document.sections as Array<Record<string, unknown>>;
const statsIndex = homeSections.findIndex(
  (section) => section._type === "benefits" && section.variant === "stat",
);
assert.ok(statsIndex >= 0);
const homeIntake = homeSections[statsIndex + 1];
assert.equal(homeIntake?._type, "intakeForm");
assert.equal(homeIntake?._key, stableKey("home-individual-inquiry"));
assert.equal(homeIntake?.formKind, "individual");
assert.equal(homeIntake?.layout, "split");
assert.equal(homeIntake?.campaign, "homepage-individual");
assert.equal(homeSections[statsIndex + 2]?._type, "testimonials");

for (const practiceDoc of byType("practicePage")) {
  const sections = practiceDoc.document.sections as Array<Record<string, unknown>>;
  const slug = (practiceDoc.document.slug as { current: string }).current;
  const directoryLabel = practiceDoc.document.directoryLabel as string;
  const lastCollectionIndex = sections.findLastIndex(
    (section) => section._type === "productCollection",
  );
  const faqIndex = sections.findIndex((section) => section._type === "faq");
  assert.ok(lastCollectionIndex >= 0, slug);
  assert.equal(faqIndex, lastCollectionIndex + 2, slug);
  assert.deepEqual(sections[lastCollectionIndex + 1], {
    _type: "intakeForm",
    _key: stableKey(`practice.${slug}.quote-form`),
    formKind: "quote",
    heading: "Request pricing for your practice",
    intro:
      "List the supplies you order and the quantities you need. Our sales team will reply with pricing.",
    practiceContext: directoryLabel,
  });
}

const fallbackPracticePlan = planContentImport({
  homepage: {
    ...defaultHomepageContent,
    practiceNavLinks: [],
    testimonials: [],
    partners: [],
  },
  practices: [defaultPracticeSolutions[0]!],
  policies: [],
  assets: [],
});
const fallbackPractice = fallbackPracticePlan.documents.find((doc) => doc.type === "practicePage");
assert.ok(fallbackPractice);
const fallbackIntake = (
  fallbackPractice.document.sections as Array<Record<string, unknown>>
).find((section) => section._type === "intakeForm");
assert.equal(fallbackIntake?.practiceContext, defaultPracticeSolutions[0]!.title);

for (const policyDoc of byType("policyPage")) {
  const sections = policyDoc.document.sections as Array<Record<string, unknown>>;
  const slug = (policyDoc.document.slug as { current: string }).current;
  const intakeSections = sections.filter((section) => section._type === "intakeForm");
  if (slug === "credit-program-terms-and-conditions") {
    assert.equal(intakeSections.length, 1);
    const richTextIndex = sections.findIndex((section) => section._type === "richText");
    assert.equal(richTextIndex, sections.length - 2);
    assert.deepEqual(sections.at(-1), {
      _type: "intakeForm",
      _key: stableKey(`${slug}-credit-application`),
      formKind: "credit_application",
      heading: "Apply for business credit",
      intro:
        "Submit your business details and references. Our credit team reviews each application and follows up with next steps.",
    });
  } else {
    assert.equal(intakeSections.length, 0, slug);
  }
}

const formLinksPlan = planContentImport({
  homepage: {
    ...defaultHomepageContent,
    industrySegments: [
      { title: "Quote", href: "/request-a-quote" },
      { title: "Individual", href: "/individual-supplies" },
      { title: "Credit", href: "/credit-application" },
    ],
    testimonials: [],
    partners: [],
  },
  practices: [],
  policies: [],
  assets: [],
});
const formLinksHome = formLinksPlan.documents.find((document) => document.type === "homePage");
const formLinksAudience = (
  formLinksHome?.document.sections as Array<{
    _type: string;
    variant?: string;
    items?: Array<{ title: string; link?: { destination?: string } }>;
  }>
)?.find((section) => section._type === "benefits" && section.variant === "audience");
assert.deepEqual(
  formLinksAudience?.items?.map((item) => [item.title, item.link?.destination]),
  [
    ["Quote", "quote"],
    ["Individual", "individual"],
    ["Credit", "creditApplication"],
  ],
);

console.log("marketing cms checks ok");
console.log(
  JSON.stringify(
    byType("policyPage").map((policy) => ({
      slug: policy.sourcePath,
      unsupported: policy.issues,
      blocks: (policy.document.sections as Array<{ _type: string; body?: unknown[] }>).find(
        (section) => section._type === "richText",
      )?.body?.length,
    })),
  ),
);

const slugCalls: Array<Record<string, unknown>> = [];
const slugContext = {
  document: { _id: "drafts.page-self" },
  getClient: () => ({
    fetch: async <T,>(_query: string, params: Record<string, unknown>): Promise<T> => {
      slugCalls.push(params);
      return (params.slug === "urgent-care-solutions" ? 1 : 0) as T;
    },
  }),
};
assert.equal(
  await uniqueSlugMessage("contact", slugContext),
  "Use one lowercase kebab-case segment that is not reserved.",
);
assert.equal(
  await uniqueSlugMessage({ current: "Studio" }, slugContext),
  "Use one lowercase kebab-case segment that is not reserved.",
);
assert.equal(slugCalls.length, 0);
assert.equal(
  await uniqueSlugMessage({ current: "urgent-care-solutions" }, slugContext),
  "Another page already uses that address.",
);
assert.deepEqual(slugCalls[0], {
  slug: "urgent-care-solutions",
  id: "page-self",
  draft: "drafts.page-self",
});
assert.equal(await uniqueSlugMessage({ current: "privacy-policy" }, slugContext), true);
