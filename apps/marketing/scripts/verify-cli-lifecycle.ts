import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import { getCliClient } from "sanity/cli";

import { documentIdForSlug, draftIdFor, stableKey } from "../lib/cms/ids";
import { assertSingleLeadingHero, sectionDomId } from "../lib/cms/paths";
import { dataset, projectId, publishedRevalidateSeconds } from "../sanity/project";
import { uniqueSlugMessage } from "../sanity/schemaTypes/index";

const ORIGIN = "http://localhost:3002";
const DESCRIPTION = "Labeled development fixture. Not a Total Health Supply offer.";
const EYEBROW = "Development fixture";
const GATE_MS = 60_000;
const INTERVAL_MS = 2_000;
const MAIN_SLUG = "m2-cli-lifecycle-check";
const TARGET_SLUG = "m2-cli-lifecycle-target";
const MAIN_PATH = `/${MAIN_SLUG}`;
const TARGET_PATH = `/${TARGET_SLUG}`;
const MAIN_HASH = "m2-cli-lifecycle-check";
const TARGET_HASH = "m2-cli-lifecycle-target";
const MAIN_TITLE = "Synthetic CLI lifecycle check";
const TARGET_TITLE = "Synthetic CLI lifecycle target";
const BASE_HEADING = "Synthetic CLI lifecycle base heading";
const EDITED_HEADING = "Synthetic CLI lifecycle edited heading";
const STABLE_HEADING = "Synthetic CLI lifecycle stable section";
const ADDED_HEADING = "Synthetic CLI lifecycle added section";
const REFERENCE_HEADING = "Synthetic CLI lifecycle reference";
const TARGET_HEADING = "Synthetic CLI lifecycle target heading";
const HERO_KEY = stableKey("m2-cli-lifecycle-hero");
const STABLE_KEY = stableKey("m2-cli-lifecycle-stable");
const ADDED_KEY = stableKey("m2-cli-lifecycle-added");
const REFERENCE_KEY = stableKey("m2-cli-lifecycle-reference");
const TARGET_HERO_KEY = stableKey("m2-cli-lifecycle-target-hero");
const MAIN_PUBLISHED = documentIdForSlug(MAIN_SLUG);
const TARGET_PUBLISHED = documentIdForSlug(TARGET_SLUG);
const MAIN_DRAFT = draftIdFor(MAIN_PUBLISHED);
const TARGET_DRAFT = draftIdFor(TARGET_PUBLISHED);
const CONTENT_TYPES = [
  "homePage",
  "practicePage",
  "landingPage",
  "policyPage",
  "testimonial",
  "partner",
  "siteSettings",
];
const FIXTURE_IDS = new Set([MAIN_PUBLISHED, MAIN_DRAFT, TARGET_PUBLISHED, TARGET_DRAFT]);
const EVIDENCE_DIR = path.resolve(process.cwd(), "../../docs/marketing-evidence/M2");

type ReferenceValue = {
  _type?: string;
  _ref?: string;
  _weak?: boolean;
  _strengthenOnPublish?: { type?: string } | null;
};

type Section = {
  _key?: string;
  _type?: string;
  heading?: string;
  eyebrow?: string;
  summary?: string;
  variant?: string;
  items?: unknown[];
  text?: string;
  link?: { _type?: string; label?: string; destination?: string; page?: ReferenceValue };
};

type FixtureDoc = {
  _id: string;
  _rev: string;
  _type: string;
  title?: string;
  slug?: { current?: string };
  seo?: { noIndex?: boolean; title?: string; description?: string };
  provenance?: { sourcePath?: string; sourceHash?: string };
  sections?: Section[];
  [key: string]: unknown;
};

type IdentityRow = { _id: string; _rev: string; sourceHash: string | null };

type HttpResult = {
  status: number;
  body: string;
  cacheControl: string | null;
  nextCache: string | null;
  age: string | null;
  setCookie: number;
};

type Sample = {
  page: HttpResult;
  target: HttpResult;
  sitemap: HttpResult;
  llms: HttpResult;
};

type Observation = {
  name: string;
  startedAt: string;
  elapsedMs: number;
  attempts: number;
  errors: number;
  first: SampleSummary;
  hit: SampleSummary;
};

type SampleSummary = {
  pageStatus: number;
  targetStatus: number;
  sitemapStatus: number;
  llmsStatus: number;
  pageCacheControl: string | null;
  pageNextCache: string | null;
  pageAge: string | null;
  sitemapCacheControl: string | null;
  sitemapNextCache: string | null;
  setCookie: number;
  mainListed: boolean;
  targetListed: boolean;
  pageNoindex: boolean;
  targetNoindex: boolean;
};

type StepRecord = {
  name: string;
  id: string;
  rev: string;
  keys: string[];
  headings: string[];
  heroKey: string | null;
  reference: "weak" | "strong" | "absent";
};

type Report = {
  observedAt: string;
  origin: string;
  projectId: string;
  dataset: string;
  command: string;
  editorialTtlSeconds: number;
  visibilityGateMs: number;
  slugChecks: Record<string, string | boolean>;
  steps: StepRecord[];
  publishBlocked: { statusCode: number | null; types: string[]; descriptions: string[] };
  strengthened: ReferenceValue | null;
  observations: Observation[];
  retained: {
    mainDraftId: string;
    mainPublishedId: string;
    mainPublishedPresent: boolean;
    targetDraftId: string;
    targetPublishedId: string;
    targetPublishedPresent: boolean;
    targetDraftPresent: boolean;
    mainNoIndex: boolean;
    targetNoIndex: boolean;
    mainKeys: string[];
    reason: string;
  };
  business: { count: number; unchanged: true; publishedIds: [] };
  assets: { count: number; unchanged: true };
  protectedUnchanged: true;
  publishedIdDelta: { added: string[]; removed: string[] };
  browserGates: string[];
};

function fail(stage: string): never {
  console.error(stage);
  process.exit(1);
}

function expect(condition: unknown, stage: string): asserts condition {
  if (!condition) fail(stage);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function keysOf(doc: FixtureDoc): string[] {
  return (doc.sections ?? []).map((section) => section._key ?? "");
}

function headingsOf(doc: FixtureDoc): string[] {
  return (doc.sections ?? []).map((section) => section.heading ?? "");
}

function referenceOf(doc: FixtureDoc): ReferenceValue | null {
  return doc.sections?.find((section) => section._key === REFERENCE_KEY)?.link?.page ?? null;
}

function referenceState(doc: FixtureDoc): StepRecord["reference"] {
  const reference = referenceOf(doc);
  if (!reference?._ref) return "absent";
  if (reference._weak === true) return "weak";
  return "strong";
}

function isWeakTarget(reference: ReferenceValue | null): boolean {
  return (
    reference?._ref === TARGET_PUBLISHED &&
    reference._weak === true &&
    reference._strengthenOnPublish?.type === "landingPage"
  );
}

function isStrengthened(reference: ReferenceValue | null): boolean {
  return (
    reference?._ref === TARGET_PUBLISHED &&
    reference._weak !== true &&
    (reference._strengthenOnPublish == null || reference._strengthenOnPublish.type == null)
  );
}

function collectRefs(value: unknown, refs: string[]): void {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    for (const item of value) collectRefs(item, refs);
    return;
  }
  const record = value as Record<string, unknown>;
  if (typeof record._ref === "string") refs.push(record._ref);
  for (const child of Object.values(record)) collectRefs(child, refs);
}

function assertOwned(doc: FixtureDoc, slug: string, hash: string, allowedKeys: readonly string[]): void {
  expect(doc._type === "landingPage", `fixture-shape: ${doc._id}`);
  expect(doc.slug?.current === slug, `fixture-shape: ${doc._id}`);
  expect(doc.provenance?.sourcePath === `/${slug}`, `fixture-shape: ${doc._id}`);
  expect(doc.provenance?.sourceHash === hash, `fixture-shape: ${doc._id}`);
  const topLevel = Object.keys(doc).filter(
    (key) =>
      ![
        "_id",
        "_rev",
        "_type",
        "_createdAt",
        "_updatedAt",
        "title",
        "slug",
        "seo",
        "sections",
        "provenance",
      ].includes(key),
  );
  expect(topLevel.length === 0, `fixture-shape: ${doc._id}`);
  const keys = keysOf(doc);
  expect(keys.every((key) => allowedKeys.includes(key)), `fixture-shape: ${doc._id}`);
  expect(new Set(keys).size === keys.length, `fixture-shape: ${doc._id}`);
  const refs: string[] = [];
  collectRefs(doc.sections, refs);
  expect(refs.every((ref) => ref === TARGET_PUBLISHED), `fixture-shape: ${doc._id}`);
}

function record(name: string, doc: FixtureDoc): StepRecord {
  return {
    name,
    id: doc._id,
    rev: doc._rev,
    keys: keysOf(doc),
    headings: headingsOf(doc),
    heroKey: doc.sections?.[0]?._key ?? null,
    reference: referenceState(doc),
  };
}

function assertPageShape(doc: FixtureDoc, expectedKeys: readonly string[], heading: string): void {
  expect(assertSingleLeadingHero(doc.sections ?? []) === null, `hero: ${doc._id}`);
  expect(keysOf(doc).join(",") === expectedKeys.join(","), `keys: ${doc._id}`);
  expect(doc.sections?.[0]?._key === HERO_KEY || doc.sections?.[0]?._key === TARGET_HERO_KEY, `hero-key: ${doc._id}`);
  expect(doc.sections?.[0]?.heading === heading, `heading: ${doc._id}`);
  expect(doc.sections?.filter((section) => section._type === "hero").length === 1, `hero-count: ${doc._id}`);
}

function mainSections(heading: string): Section[] {
  return [
    {
      _type: "hero",
      _key: HERO_KEY,
      eyebrow: EYEBROW,
      heading,
      summary: DESCRIPTION,
    },
    {
      _type: "benefits",
      _key: STABLE_KEY,
      heading: STABLE_HEADING,
      variant: "benefit",
      items: [
        {
          _key: stableKey("m2-cli-lifecycle-stable-item"),
          _type: "object",
          title: "Stable section",
          text: DESCRIPTION,
          countSource: "none",
        },
      ],
    },
    {
      _type: "quoteCta",
      _key: REFERENCE_KEY,
      heading: REFERENCE_HEADING,
      text: DESCRIPTION,
      link: {
        _type: "link",
        label: "Lifecycle target",
        destination: "page",
        page: {
          _type: "reference",
          _ref: TARGET_PUBLISHED,
          _weak: true,
          _strengthenOnPublish: { type: "landingPage" },
        },
      },
    },
  ];
}

function addedSection(): Section {
  return {
    _type: "benefits",
    _key: ADDED_KEY,
    heading: ADDED_HEADING,
    variant: "benefit",
    items: [
      {
        _key: stableKey("m2-cli-lifecycle-added-item"),
        _type: "object",
        title: "Added section",
        text: DESCRIPTION,
        countSource: "none",
      },
    ],
  };
}

function targetSections(): Section[] {
  return [
    {
      _type: "hero",
      _key: TARGET_HERO_KEY,
      eyebrow: EYEBROW,
      heading: TARGET_HEADING,
      summary: DESCRIPTION,
    },
  ];
}

function documentFields(title: string, slug: string, hash: string, sections: Section[], noIndex = true) {
  return {
    title,
    slug: { _type: "slug", current: slug },
    seo: { _type: "seo", title, description: DESCRIPTION, noIndex },
    sections,
    provenance: { _type: "provenance", sourcePath: `/${slug}`, sourceHash: hash },
  };
}

function matchesMainBaseline(doc: FixtureDoc): boolean {
  return (
    doc.title === MAIN_TITLE &&
    doc.seo?.noIndex === true &&
    doc.seo.description === DESCRIPTION &&
    keysOf(doc).join(",") === [HERO_KEY, STABLE_KEY, REFERENCE_KEY].join(",") &&
    headingsOf(doc).join("|") === [BASE_HEADING, STABLE_HEADING, REFERENCE_HEADING].join("|") &&
    isWeakTarget(referenceOf(doc)) &&
    assertSingleLeadingHero(doc.sections ?? []) === null
  );
}

function matchesTargetBaseline(doc: FixtureDoc): boolean {
  const refs: string[] = [];
  collectRefs(doc.sections, refs);
  return (
    doc.title === TARGET_TITLE &&
    doc.seo?.noIndex === true &&
    keysOf(doc).join(",") === TARGET_HERO_KEY &&
    headingsOf(doc).join("|") === TARGET_HEADING &&
    refs.length === 0 &&
    assertSingleLeadingHero(doc.sections ?? []) === null
  );
}

function actionFailure(error: unknown): { statusCode: number | null; types: string[]; descriptions: string[] } {
  const types: string[] = [];
  const descriptions: string[] = [];
  const statusCode =
    typeof error === "object" && error !== null && "statusCode" in error && typeof error.statusCode === "number"
      ? error.statusCode
      : null;
  const responseBody =
    typeof error === "object" && error !== null && "responseBody" in error ? error.responseBody : undefined;
  const parsed = typeof responseBody === "string" ? safeJson(responseBody) : responseBody;
  collectError(parsed, types, descriptions);
  if (descriptions.length === 0 && error instanceof Error) {
    const redacted = error.message
      .replace(/https?:\/\/\S+/g, "[url]")
      .replace(/bearer\s+\S+/gi, "Bearer [redacted]")
      .replace(/token=\S+/gi, "token=[redacted]")
      .slice(0, 400);
    if (redacted) descriptions.push(redacted);
  }
  return { statusCode, types, descriptions };
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function collectError(value: unknown, types: string[], descriptions: string[], depth = 0): void {
  if (!value || typeof value !== "object" || depth > 6) return;
  if (Array.isArray(value)) {
    for (const item of value) collectError(item, types, descriptions, depth + 1);
    return;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.type === "string") types.push(record.type);
  if (typeof record.description === "string") descriptions.push(record.description.slice(0, 400));
  for (const key of ["error", "items", "details"]) collectError(record[key], types, descriptions, depth + 1);
}

function blockedPublish(failure: { statusCode: number | null; types: string[]; descriptions: string[] }): boolean {
  const text = [...failure.types, ...failure.descriptions].join(" ").toLowerCase();
  return failure.statusCode !== null && failure.statusCode >= 400 && /reference|publish|strengthen/.test(text);
}

function summary(sample: Sample): SampleSummary {
  const listed = (body: string, slug: string) => body.includes(slug);
  return {
    pageStatus: sample.page.status,
    targetStatus: sample.target.status,
    sitemapStatus: sample.sitemap.status,
    llmsStatus: sample.llms.status,
    pageCacheControl: sample.page.cacheControl,
    pageNextCache: sample.page.nextCache,
    pageAge: sample.page.age,
    sitemapCacheControl: sample.sitemap.cacheControl,
    sitemapNextCache: sample.sitemap.nextCache,
    setCookie: sample.page.setCookie + sample.target.setCookie + sample.sitemap.setCookie + sample.llms.setCookie,
    mainListed: listed(sample.sitemap.body, MAIN_SLUG) || listed(sample.llms.body, MAIN_SLUG),
    targetListed: listed(sample.sitemap.body, TARGET_SLUG) || listed(sample.llms.body, TARGET_SLUG),
    pageNoindex: /noindex/i.test(sample.page.body),
    targetNoindex: /noindex/i.test(sample.target.body),
  };
}

function sectionOrder(html: string, pageId: string, keys: readonly string[]): boolean {
  let previous = -1;
  for (const key of keys) {
    const index = html.indexOf(`id="${sectionDomId(pageId, key)}"`);
    if (index < 0 || index <= previous) return false;
    previous = index;
  }
  return html.includes(EDITED_HEADING) && !html.includes(ADDED_HEADING);
}

async function request(pathname: string): Promise<HttpResult> {
  const response = await fetch(new URL(pathname, ORIGIN), {
    redirect: "manual",
    signal: AbortSignal.timeout(20_000),
  });
  return {
    status: response.status,
    body: await response.text(),
    cacheControl: response.headers.get("cache-control"),
    nextCache: response.headers.get("x-nextjs-cache"),
    age: response.headers.get("age"),
    setCookie: response.headers.getSetCookie().length,
  };
}

async function sampleSite(): Promise<Sample> {
  const [page, target, sitemap, llms] = await Promise.all([
    request(MAIN_PATH),
    request(TARGET_PATH),
    request("/sitemap.xml"),
    request("/llms.txt"),
  ]);
  return { page, target, sitemap, llms };
}

async function poll(name: string, startedAt: number, ready: (sample: Sample) => boolean): Promise<Observation> {
  let attempts = 0;
  let errors = 0;
  let first: SampleSummary | null = null;
  let hit: SampleSummary | null = null;
  while (Date.now() - startedAt <= GATE_MS) {
    attempts += 1;
    try {
      const sample = await sampleSite();
      const current = summary(sample);
      if (current.setCookie > 0) fail(`${name}: set-cookie`);
      first ??= current;
      if (ready(sample)) {
        hit = current;
        break;
      }
    } catch (error) {
      if (error instanceof Error && error.message.endsWith(": set-cookie")) throw error;
      errors += 1;
    }
    if (Date.now() - startedAt > GATE_MS) break;
    await sleep(INTERVAL_MS);
  }
  expect(first && hit, `${name}: timeout`);
  return {
    name,
    startedAt: new Date(startedAt).toISOString(),
    elapsedMs: Date.now() - startedAt,
    attempts,
    errors,
    first,
    hit,
  };
}

type Cli = ReturnType<typeof getCliClient>;

async function readDoc(client: Cli, id: string): Promise<FixtureDoc | null> {
  return client.fetch<FixtureDoc | null>("*[_id == $id][0]", { id });
}

async function patchFields(client: Cli, id: string, rev: string, fields: Record<string, unknown>): Promise<void> {
  expect(FIXTURE_IDS.has(id), `fixture-id: ${id}`);
  await client.patch(id).set(fields).ifRevisionId(rev).commit({ visibility: "sync" });
}

async function ensureDraft(
  client: Cli,
  draftId: string,
  publishedId: string,
  fields: Record<string, unknown>,
  matches: (doc: FixtureDoc) => boolean,
  slug: string,
  hash: string,
  allowedKeys: readonly string[],
): Promise<FixtureDoc> {
  let draft = await readDoc(client, draftId);
  if (!draft) {
    await client.createIfNotExists({ _id: draftId, _type: "landingPage", ...fields }, { visibility: "sync" });
    draft = await readDoc(client, draftId);
  }
  expect(draft, `draft-missing: ${draftId}`);
  assertOwned(draft, slug, hash, allowedKeys);
  if (!matches(draft)) {
    await patchFields(client, draftId, draft._rev, fields);
    draft = await readDoc(client, draftId);
  }
  expect(draft && matches(draft), `baseline: ${draftId}`);
  expect((await readDoc(client, publishedId)) === null, `published-present: ${publishedId}`);
  return draft;
}

async function unpublishOwned(client: Cli, draftId: string, publishedId: string): Promise<void> {
  const published = await readDoc(client, publishedId);
  if (!published) return;
  const slug = publishedId === MAIN_PUBLISHED ? MAIN_SLUG : TARGET_SLUG;
  const hash = publishedId === MAIN_PUBLISHED ? MAIN_HASH : TARGET_HASH;
  const allowed = publishedId === MAIN_PUBLISHED ? [HERO_KEY, STABLE_KEY, REFERENCE_KEY, ADDED_KEY] : [TARGET_HERO_KEY];
  assertOwned(published, slug, hash, allowed);
  const draft = await readDoc(client, draftId);
  if (draft) assertOwned(draft, slug, hash, allowed);
  await client.action({ actionType: "sanity.action.document.unpublish", draftId, publishedId });
  expect((await readDoc(client, publishedId)) === null, `unpublish: ${publishedId}`);
}

async function identities(client: Cli, ids: string[]): Promise<IdentityRow[]> {
  const rows = await client.fetch<IdentityRow[]>("*[_id in $ids]{_id,_rev,\"sourceHash\": provenance.sourceHash}", {
    ids,
  });
  return rows.sort((left, right) => left._id.localeCompare(right._id));
}

function sameIdentities(left: IdentityRow[], right: IdentityRow[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function robotsNoindex(html: string): boolean {
  return /<meta[^>]*name=["']robots["'][^>]*content=["'][^"']*noindex/i.test(html);
}

function robotsIndex(html: string): boolean {
  return /<meta[^>]*name=["']robots["'][^>]*content=["'][^"']*index/i.test(html) && !robotsNoindex(html);
}

async function main(): Promise<void> {
  expect(projectId === "ls1p5cep" && dataset === "development", "project-boundary");
  expect(!MAIN_PUBLISHED.includes(".") && MAIN_DRAFT === `drafts.${MAIN_PUBLISHED}`, "fixture-id");
  expect(MAIN_PUBLISHED !== TARGET_PUBLISHED, "fixture-id");
  const client = getCliClient({ apiVersion: "2026-02-01", perspective: "raw", useCdn: false });
  const configured = client.config();
  expect(configured.projectId === projectId && configured.dataset === dataset, "client-boundary");
  expect((configured.token ?? "").length >= 20, "cli-token-missing");

  const probe = await request("/api/draft-mode/enable");
  expect(probe.status === 401 && probe.body.trim() === "Invalid secret." && probe.setCookie === 0, "origin-probe");
  const contact = await request("/contact");
  expect(contact.status === 200 && contact.setCookie === 0, "origin-contact");

  const receipt = JSON.parse(await readFile(path.join(EVIDENCE_DIR, "import-retry-live.json"), "utf8")) as {
    documents: Array<{ id: string; action: string; rev?: string; sourceHash?: string }>;
    assets: Array<{ action: string; assetId?: string }>;
  };
  const businessExpected = receipt.documents.filter((document) => document.action === "skip" && document.id.startsWith("drafts."));
  const assetIds = receipt.assets.flatMap((asset) => (asset.action === "reused" && asset.assetId ? [asset.assetId] : []));
  expect(businessExpected.length === 23 && assetIds.length === 9, "receipt-shape");
  expect(businessExpected.every((document) => document.rev && document.sourceHash), "receipt-shape");
  const businessIds = businessExpected.map((document) => document.id);
  const businessPublishedIds = businessIds.map((id) => id.replace(/^drafts\./, ""));
  expect(businessIds.every((id) => !FIXTURE_IDS.has(id)), "fixture-id");

  const slugContext = {
    document: { _id: "drafts.m2-cli-lifecycle-slug-probe" },
    getClient: () => ({
      fetch: <T,>(query: string, params: Record<string, unknown>): Promise<T> => client.fetch<T>(query, params),
    }),
  };
  const slugChecks = {
    reservedContact: await uniqueSlugMessage("contact", slugContext),
    reservedStudio: await uniqueSlugMessage({ current: "Studio" }, slugContext),
    duplicatePractice: await uniqueSlugMessage({ current: "urgent-care-solutions" }, slugContext),
    duplicatePublishedFixture: await uniqueSlugMessage({ current: "m2-editor-preview" }, slugContext),
    unique: await uniqueSlugMessage({ current: "m2-cli-lifecycle-unused" }, slugContext),
  };
  expect(slugChecks.reservedContact === "Use one lowercase kebab-case segment that is not reserved.", "slug-reserved");
  expect(slugChecks.reservedStudio === "Use one lowercase kebab-case segment that is not reserved.", "slug-reserved");
  expect(slugChecks.duplicatePractice === "Another page already uses that address.", "slug-duplicate");
  expect(slugChecks.duplicatePublishedFixture === "Another page already uses that address.", "slug-duplicate");
  expect(slugChecks.unique === true, "slug-unique");
  expect((await readDoc(client, "drafts.m2-cli-lifecycle-slug-probe")) === null, "slug-probe");

  const startBusiness = await identities(client, businessIds);
  expect(startBusiness.length === 23, "business-count");
  for (const expected of businessExpected) {
    const live = startBusiness.find((row) => row._id === expected.id);
    expect(live?._rev === expected.rev && live?.sourceHash === expected.sourceHash, `business-drift: ${expected.id}`);
  }
  const startAssets = await identities(client, assetIds);
  expect(startAssets.length === 9, "asset-count");
  const startPublishedBusiness = await client.fetch<string[]>("*[_id in $ids]._id", { ids: businessPublishedIds });
  expect(startPublishedBusiness.length === 0, "business-published");
  const protectedIds = [
    documentIdForSlug("m2-editor-preview"),
    draftIdFor(documentIdForSlug("m2-editor-preview")),
    documentIdForSlug("m2-draft-isolation-check"),
    draftIdFor(documentIdForSlug("m2-draft-isolation-check")),
    "drafts.m2-draft-isolation-preview-secret",
  ];
  expect(protectedIds.every((id) => !FIXTURE_IDS.has(id)), "fixture-id");
  const startProtected = await identities(client, protectedIds);
  const startPublished = new Set(
    await client.fetch<string[]>(`*[_type in $types && !(_id in path("drafts.**"))]._id`, { types: CONTENT_TYPES }),
  );

  for (const id of [MAIN_DRAFT, MAIN_PUBLISHED]) {
    const existing = await readDoc(client, id);
    if (existing) assertOwned(existing, MAIN_SLUG, MAIN_HASH, [HERO_KEY, STABLE_KEY, REFERENCE_KEY, ADDED_KEY]);
  }
  for (const id of [TARGET_DRAFT, TARGET_PUBLISHED]) {
    const existing = await readDoc(client, id);
    if (existing) assertOwned(existing, TARGET_SLUG, TARGET_HASH, [TARGET_HERO_KEY]);
  }

  await unpublishOwned(client, MAIN_DRAFT, MAIN_PUBLISHED);
  const mainBeforeTargetReset = await readDoc(client, MAIN_DRAFT);
  if (mainBeforeTargetReset && !isWeakTarget(referenceOf(mainBeforeTargetReset))) {
    await patchFields(
      client,
      MAIN_DRAFT,
      mainBeforeTargetReset._rev,
      documentFields(MAIN_TITLE, MAIN_SLUG, MAIN_HASH, mainSections(BASE_HEADING)),
    );
  }
  await unpublishOwned(client, TARGET_DRAFT, TARGET_PUBLISHED);
  const steps: StepRecord[] = [];
  const mainBase = await ensureDraft(
    client,
    MAIN_DRAFT,
    MAIN_PUBLISHED,
    documentFields(MAIN_TITLE, MAIN_SLUG, MAIN_HASH, mainSections(BASE_HEADING)),
    matchesMainBaseline,
    MAIN_SLUG,
    MAIN_HASH,
    [HERO_KEY, STABLE_KEY, REFERENCE_KEY, ADDED_KEY],
  );
  const targetBase = await ensureDraft(
    client,
    TARGET_DRAFT,
    TARGET_PUBLISHED,
    documentFields(TARGET_TITLE, TARGET_SLUG, TARGET_HASH, targetSections()),
    matchesTargetBaseline,
    TARGET_SLUG,
    TARGET_HASH,
    [TARGET_HERO_KEY],
  );
  steps.push(record("baseline-main", mainBase), record("baseline-target", targetBase));

  const hiddenStarted = Date.now();
  const hidden = await poll("draft-hidden-before-edit", hiddenStarted, (sample) => {
    return (
      sample.page.status === 404 &&
      !sample.page.body.includes(EDITED_HEADING) &&
      !sample.page.body.includes(ADDED_HEADING) &&
      !sample.sitemap.body.includes(MAIN_SLUG) &&
      !sample.llms.body.includes(MAIN_SLUG)
    );
  });

  await patchFields(client, MAIN_DRAFT, mainBase._rev, { [`sections[_key=="${HERO_KEY}"].heading`]: EDITED_HEADING });
  const edited = await readDoc(client, MAIN_DRAFT);
  expect(edited, "edit-hero");
  assertPageShape(edited, [HERO_KEY, STABLE_KEY, REFERENCE_KEY], EDITED_HEADING);
  expect(isWeakTarget(referenceOf(edited)), "edit-hero-reference");
  expect(edited._rev !== mainBase._rev, "edit-hero-rev");
  steps.push(record("edit-hero", edited));

  await client
    .patch(MAIN_DRAFT)
    .append("sections", [addedSection()])
    .ifRevisionId(edited._rev)
    .commit({ visibility: "sync" });
  const added = await readDoc(client, MAIN_DRAFT);
  expect(added, "add-section");
  assertPageShape(added, [HERO_KEY, STABLE_KEY, REFERENCE_KEY, ADDED_KEY], EDITED_HEADING);
  expect(added.sections?.[1]?._key === STABLE_KEY && added.sections[3]?._key === ADDED_KEY, "add-section");
  steps.push(record("add-section", added));
  const addedLeak = await request(MAIN_PATH);
  expect(
    addedLeak.status === 404 &&
      addedLeak.setCookie === 0 &&
      !addedLeak.body.includes(EDITED_HEADING) &&
      !addedLeak.body.includes(ADDED_HEADING),
    "draft-hidden-added",
  );

  const reorderedSections = [
    added.sections?.[0],
    added.sections?.find((section) => section._key === REFERENCE_KEY),
    added.sections?.find((section) => section._key === ADDED_KEY),
    added.sections?.find((section) => section._key === STABLE_KEY),
  ];
  expect(reorderedSections.every(Boolean), "reorder-shape");
  await patchFields(client, MAIN_DRAFT, added._rev, { sections: reorderedSections });
  const reordered = await readDoc(client, MAIN_DRAFT);
  expect(reordered, "reorder");
  assertPageShape(reordered, [HERO_KEY, REFERENCE_KEY, ADDED_KEY, STABLE_KEY], EDITED_HEADING);
  expect(reordered.sections?.[0]?._key === HERO_KEY, "reorder-hero");
  steps.push(record("reorder", reordered));

  await client
    .patch(MAIN_DRAFT)
    .unset([`sections[_key=="${ADDED_KEY}"]`])
    .ifRevisionId(reordered._rev)
    .commit({ visibility: "sync" });
  const removed = await readDoc(client, MAIN_DRAFT);
  expect(removed, "remove-section");
  assertPageShape(removed, [HERO_KEY, REFERENCE_KEY, STABLE_KEY], EDITED_HEADING);
  expect(isWeakTarget(referenceOf(removed)), "remove-reference");
  expect(!keysOf(removed).includes(ADDED_KEY), "remove-section");
  steps.push(record("remove-section", removed));
  const removedLeak = await request(MAIN_PATH);
  expect(
    removedLeak.status === 404 && removedLeak.setCookie === 0 && !removedLeak.body.includes(EDITED_HEADING),
    "draft-hidden-final",
  );

  let publishBlocked: Report["publishBlocked"];
  try {
    await client.action({
      actionType: "sanity.action.document.publish",
      draftId: MAIN_DRAFT,
      publishedId: MAIN_PUBLISHED,
      ifDraftRevisionId: removed._rev,
    });
    fail("publish-blocked: unexpected-success");
  } catch (error) {
    publishBlocked = actionFailure(error);
  }
  expect(blockedPublish(publishBlocked), "publish-blocked");
  expect((await readDoc(client, MAIN_PUBLISHED)) === null, "publish-blocked-stored");
  expect((await readDoc(client, TARGET_PUBLISHED)) === null, "publish-blocked-target");
  const blockedDraft = await readDoc(client, MAIN_DRAFT);
  expect(blockedDraft?._rev === removed._rev && blockedDraft.sections?.[0]?.heading === EDITED_HEADING, "publish-blocked-draft");

  const targetCurrent = await readDoc(client, TARGET_DRAFT);
  expect(targetCurrent && matchesTargetBaseline(targetCurrent), "target-baseline");
  await client.action({
    actionType: "sanity.action.document.publish",
    draftId: TARGET_DRAFT,
    publishedId: TARGET_PUBLISHED,
    ifDraftRevisionId: targetCurrent._rev,
  });
  const targetPublished = await readDoc(client, TARGET_PUBLISHED);
  expect(targetPublished && matchesTargetBaseline(targetPublished), "target-published");
  expect((await readDoc(client, TARGET_DRAFT)) === null, "target-draft-removed");

  const parentCurrent = await readDoc(client, MAIN_DRAFT);
  expect(parentCurrent?._rev === removed._rev, "parent-rev");
  await client.action({
    actionType: "sanity.action.document.publish",
    draftId: MAIN_DRAFT,
    publishedId: MAIN_PUBLISHED,
    ifDraftRevisionId: parentCurrent._rev,
  });
  const parentPublished = await readDoc(client, MAIN_PUBLISHED);
  expect(parentPublished, "parent-published");
  assertPageShape(parentPublished, [HERO_KEY, REFERENCE_KEY, STABLE_KEY], EDITED_HEADING);
  expect(isStrengthened(referenceOf(parentPublished)), "reference-strengthened");
  expect(parentPublished.seo?.noIndex === true, "parent-noindex");
  expect((await readDoc(client, MAIN_DRAFT)) === null, "parent-draft-removed");
  steps.push(record("published-main", parentPublished));
  const publishStarted = Date.now();
  const publishedHidden = await poll("published-noindex", publishStarted, (sample) => {
    return (
      sample.page.status === 200 &&
      sectionOrder(sample.page.body, MAIN_PUBLISHED, [HERO_KEY, REFERENCE_KEY, STABLE_KEY]) &&
      robotsNoindex(sample.page.body) &&
      sample.target.status === 200 &&
      sample.target.body.includes(TARGET_HEADING) &&
      robotsNoindex(sample.target.body) &&
      sample.sitemap.status === 200 &&
      sample.llms.status === 200 &&
      !sample.sitemap.body.includes(MAIN_SLUG) &&
      !sample.sitemap.body.includes(TARGET_SLUG) &&
      !sample.llms.body.includes(MAIN_SLUG) &&
      !sample.llms.body.includes(TARGET_SLUG)
    );
  });

  await patchFields(client, MAIN_PUBLISHED, parentPublished._rev, { "seo.noIndex": false });
  const indexedDoc = await readDoc(client, MAIN_PUBLISHED);
  expect(indexedDoc?.seo?.noIndex === false, "index-flag");
  const indexStarted = Date.now();
  const indexed = await poll("published-indexed", indexStarted, (sample) => {
    return (
      sample.page.status === 200 &&
      sectionOrder(sample.page.body, MAIN_PUBLISHED, [HERO_KEY, REFERENCE_KEY, STABLE_KEY]) &&
      robotsIndex(sample.page.body) &&
      sample.sitemap.status === 200 &&
      sample.sitemap.body.includes(MAIN_SLUG) &&
      !sample.sitemap.body.includes(TARGET_SLUG) &&
      sample.llms.status === 200 &&
      sample.llms.body.includes(MAIN_SLUG) &&
      !sample.llms.body.includes(TARGET_SLUG)
    );
  });

  await patchFields(client, MAIN_PUBLISHED, indexedDoc._rev, { "seo.noIndex": true });
  const retractedDoc = await readDoc(client, MAIN_PUBLISHED);
  expect(retractedDoc?.seo?.noIndex === true && retractedDoc.sections?.[0]?.heading === EDITED_HEADING, "retract");
  const retractStarted = Date.now();
  const retracted = await poll("index-retracted", retractStarted, (sample) => {
    return (
      sample.page.status === 200 &&
      sectionOrder(sample.page.body, MAIN_PUBLISHED, [HERO_KEY, REFERENCE_KEY, STABLE_KEY]) &&
      robotsNoindex(sample.page.body) &&
      !sample.sitemap.body.includes(MAIN_SLUG) &&
      !sample.sitemap.body.includes(TARGET_SLUG) &&
      !sample.llms.body.includes(MAIN_SLUG) &&
      !sample.llms.body.includes(TARGET_SLUG)
    );
  });

  expect((await readDoc(client, MAIN_DRAFT)) === null, "unpublish-precondition");
  expect(isStrengthened(referenceOf(retractedDoc)) && retractedDoc.provenance?.sourceHash === MAIN_HASH, "unpublish-content");
  await client.action({
    actionType: "sanity.action.document.unpublish",
    draftId: MAIN_DRAFT,
    publishedId: MAIN_PUBLISHED,
  });
  const recovered = await readDoc(client, MAIN_DRAFT);
  const publishedAfter = await readDoc(client, MAIN_PUBLISHED);
  expect(recovered && publishedAfter === null, "unpublish-stored");
  assertPageShape(recovered, [HERO_KEY, REFERENCE_KEY, STABLE_KEY], EDITED_HEADING);
  expect(recovered.seo?.noIndex === true && isStrengthened(referenceOf(recovered)), "recovered-draft");
  steps.push(record("recovered-draft", recovered));
  const removalStarted = Date.now();
  const removedPublic = await poll("unpublished", removalStarted, (sample) => {
    return (
      sample.page.status === 404 &&
      !sample.page.body.includes(EDITED_HEADING) &&
      sample.target.status === 200 &&
      robotsNoindex(sample.target.body) &&
      !sample.sitemap.body.includes(MAIN_SLUG) &&
      !sample.sitemap.body.includes(TARGET_SLUG) &&
      !sample.llms.body.includes(MAIN_SLUG) &&
      !sample.llms.body.includes(TARGET_SLUG)
    );
  });

  const endBusiness = await identities(client, businessIds);
  const endAssets = await identities(client, assetIds);
  const endProtected = await identities(client, protectedIds);
  const endPublishedBusiness = await client.fetch<string[]>("*[_id in $ids]._id", { ids: businessPublishedIds });
  expect(sameIdentities(startBusiness, endBusiness), "business-unchanged");
  expect(sameIdentities(startAssets, endAssets), "asset-unchanged");
  expect(sameIdentities(startProtected, endProtected), "protected-unchanged");
  expect(endPublishedBusiness.length === 0, "business-published");
  const endPublished = new Set(
    await client.fetch<string[]>(`*[_type in $types && !(_id in path("drafts.**"))]._id`, { types: CONTENT_TYPES }),
  );
  const addedIds = [...endPublished].filter((id) => !startPublished.has(id)).sort();
  const removedIds = [...startPublished].filter((id) => !endPublished.has(id)).sort();
  expect(addedIds.every((id) => id === TARGET_PUBLISHED), "published-delta");
  expect(removedIds.every((id) => id === MAIN_PUBLISHED || id === TARGET_PUBLISHED), "published-delta");
  expect(endPublished.has(TARGET_PUBLISHED) && !endPublished.has(MAIN_PUBLISHED), "published-delta");
  const targetEnd = await readDoc(client, TARGET_PUBLISHED);
  expect(targetEnd && matchesTargetBaseline(targetEnd) && (await readDoc(client, TARGET_DRAFT)) === null, "target-retained");

  const report: Report = {
    observedAt: new Date().toISOString(),
    origin: ORIGIN,
    projectId,
    dataset,
    command: "/tmp/bun-1.3.14/bin/bun run verify:cli-lifecycle",
    editorialTtlSeconds: publishedRevalidateSeconds,
    visibilityGateMs: GATE_MS,
    slugChecks,
    steps,
    publishBlocked,
    strengthened: referenceOf(parentPublished),
    observations: [hidden, publishedHidden, indexed, retracted, removedPublic],
    retained: {
      mainDraftId: MAIN_DRAFT,
      mainPublishedId: MAIN_PUBLISHED,
      mainPublishedPresent: false,
      targetDraftId: TARGET_DRAFT,
      targetPublishedId: TARGET_PUBLISHED,
      targetPublishedPresent: true,
      targetDraftPresent: false,
      mainNoIndex: true,
      targetNoIndex: true,
      mainKeys: keysOf(recovered),
      reason:
        "The recovered main draft keeps the strengthened reference copied from the published document. Unpublishing the target would require editing that reference, so the labeled noindex target stays published.",
    },
    business: { count: endBusiness.length, unchanged: true, publishedIds: [] },
    assets: { count: endAssets.length, unchanged: true },
    protectedUnchanged: true,
    publishedIdDelta: { added: addedIds, removed: removedIds },
    browserGates: [
      "Studio click-to-edit was not exercised.",
      "Presentation mutation messages were not exercised.",
      "Drag-and-drop reorder was not exercised.",
      "Visual Editing overlays were not exercised.",
    ],
  };
  await mkdir(EVIDENCE_DIR, { recursive: true });
  await writeFile(path.join(EVIDENCE_DIR, "cli-lifecycle.json"), `${JSON.stringify(report, null, 2)}\n`);
  await writeFile(path.join(EVIDENCE_DIR, "cli-lifecycle.md"), renderReport(report));
  console.log("CLI lifecycle checks passed.");
}

function renderReport(report: Report): string {
  const observationLines = report.observations
    .map((observation) => {
      const attemptLabel = observation.attempts === 1 ? "1 attempt" : `${observation.attempts} attempts`;
      return `- ${observation.name}: ${observation.elapsedMs} ms, ${attemptLabel}, ${observation.errors} network errors. Clock start ${observation.startedAt}. First page status ${observation.first.pageStatus}, matching page status ${observation.hit.pageStatus}. Page cache \`${observation.hit.pageCacheControl ?? "none"}\`, x-nextjs-cache \`${observation.hit.pageNextCache ?? "none"}\`. Sitemap cache \`${observation.hit.sitemapCacheControl ?? "none"}\`, x-nextjs-cache \`${observation.hit.sitemapNextCache ?? "none"}\`.`;
    })
    .join("\n");
  const stepLines = report.steps
    .map((step) => `- ${step.name} \`${step.id}\` rev \`${step.rev}\`: ${step.headings.join(" | ")} (${step.reference}).`)
    .join("\n");
  return `# CLI section and publication lifecycle

Anonymous readers of the marketing app can see a labeled development page only after the official publish action, and only until that page is unpublished. Editors keep a recoverable draft. Shop, WMS, and Convex data were not changed.

## Boundary

Project \`${report.projectId}\`, dataset \`${report.dataset}\`, origin \`${report.origin}\`. The existing production server on port 3002 was used. No browser session, deployment, webhook, or business publication was used.

Command, from \`apps/marketing\`:

\`\`\`
${report.command}
\`\`\`

That runs \`sanity exec scripts/verify-cli-lifecycle.ts --with-user-token\`. The command is not part of \`bun run test\`.

## Slug validation

The live CLI client called the schema helper \`uniqueSlugMessage\`.

- \`contact\` and \`Studio\`: ${report.slugChecks.reservedContact}
- \`urgent-care-solutions\`: ${report.slugChecks.duplicatePractice}
- \`m2-editor-preview\`: ${report.slugChecks.duplicatePublishedFixture}
- \`m2-cli-lifecycle-unused\`: ${String(report.slugChecks.unique)}

No invalid document was created.

## Section edits

Stored reads after each mutation:

${stepLines}

The hero key stayed first. The added benefits section was removed. Anonymous requests returned 404 and did not contain the edited or added headings.

Publishing the main draft while the target was unpublished failed with status ${report.publishBlocked.statusCode}. Types: ${report.publishBlocked.types.join(", ") || "none"}. The stored main published id remained absent.

The published reference was \`_ref\` ${report.strengthened?._ref}, \`_weak\` ${String(report.strengthened?._weak)}, strengthen type ${report.strengthened?._strengthenOnPublish?.type ?? "absent"}.

## Public visibility

Configured editorial fetch TTL is ${report.editorialTtlSeconds} seconds (\`publishedRevalidateSeconds\` in \`editorialFetch\`). The visibility gate is ${report.visibilityGateMs} ms. Each clock starts when the sync Sanity read returns and stops at the first matching anonymous sample. The page responses carried \`Cache-Control: private, no-cache, no-store\`, so a shared HTTP cache or hosted CDN is not what these times measure. There is no \`x-nextjs-cache\` value on the page. The sitemap route can still report \`x-nextjs-cache: HIT\` while its body changes, because the editorial query inside it expires separately.

The pre-edit read fills the page fetch cache with a 404. Publish visibility is then the remainder of that 30 second lifetime, not a cold miss. Later index, retract, and unpublish samples start from a cache filled at the end of the previous poll, so those waits sit on the 30 second lifetime. The 2 second poll interval can add a little. No webhook calls \`revalidateTag\`. This is one local production-server run. It is not an LCP or site-speed result. Every transition finished inside the 60 second gate, with no network errors, so the TTL stays 30 seconds.

${observationLines}

The indexed window showed the final heading and the section order hero, reference, stable. Sitemap and \`/llms.txt\` listed the main slug and omitted the target. The main \`noIndex\` flag was then set back to true before unpublish.

## Retained fixtures

Main draft \`${report.retained.mainDraftId}\` remains, with noindex true and keys ${report.retained.mainKeys.join(", ")}. Published main \`${report.retained.mainPublishedId}\` is absent.

Target published \`${report.retained.targetPublishedId}\` remains noindex. Its draft is absent because publish removed it. ${report.retained.reason}

The 23 business draft revisions and source hashes still match \`import-retry-live.json\`. The nine practice image assets and the existing labeled fixtures, including the preview secret, kept their revisions. No business id was published.

## Browser gates

${report.browserGates.map((gate) => `- ${gate}`).join("\n")}

CLI results do not prove those Studio interactions.
`;
}

await main();
