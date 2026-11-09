import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ClientError } from "@sanity/client";
import type { Mutation } from "next-sanity";

import {
  applyContentImport,
  importClientOptions,
  importMode,
  isImportRevisionConflict,
  mutationsForImportWrite,
  readExpectedRevisions,
  sanityImportAdapters,
  type AssetUpload,
  type ImageAssetClient,
} from "../lib/cms/import-apply";
import { decideImportWrite, type StoredImportDocument } from "../lib/cms/import-decide";
import { documentIdForSlug } from "../lib/cms/ids";
import { planContentImport, type AssetImportSource, type PlannedDocument } from "../lib/cms/import-plan";
import { defaultHomepageContent } from "../lib/content/homepage-defaults";
import { defaultPracticeSolutions } from "../lib/content/practice-solution-defaults";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const urgentPath = "/images/practices/urgent-care-solutions.jpg";
const urgentAlt =
  "Urgent care exam room with glove boxes, wound care, and procedure supplies ready for high-volume visits";
const crop = { top: 0.1, bottom: 0.2, left: 0.3, right: 0.4 };
const hotspot = { x: 0.5, y: 0.4, height: 0.2, width: 0.3 };

const policies = readdirSync(path.join(appRoot, "content", "legal"))
  .filter((name) => name.endsWith(".meta.json"))
  .sort()
  .map((name) => {
    const meta = JSON.parse(readFileSync(path.join(appRoot, "content", "legal", name), "utf8")) as {
      title: string;
      slug: string;
    };
    return {
      slug: meta.slug,
      title: meta.title,
      html: readFileSync(path.join(appRoot, "content", "legal", `${meta.slug}.html`), "utf8"),
    };
  });

const corpusAssets = readdirSync(path.join(appRoot, "public", "images", "practices"))
  .filter((name) => name.endsWith(".jpg"))
  .sort()
  .map((name) => {
    const filePath = path.join(appRoot, "public", "images", "practices", name);
    const asset: AssetImportSource = {
      path: `/images/practices/${name}`,
      sha1: createHash("sha1").update(readFileSync(filePath)).digest("hex"),
    };
    if (asset.path === urgentPath) {
      asset.crop = crop;
      asset.hotspot = hotspot;
    }
    return asset;
  });

const source = {
  homepage: defaultHomepageContent,
  practices: defaultPracticeSolutions,
  policies,
  assets: corpusAssets,
};

assert.equal(importMode(["node", "import-content.ts"]), "dry-run");
assert.equal(importMode(["node", "import-content.ts", "--apply"]), "apply");
assert.deepEqual(readExpectedRevisions(["--expect=drafts.homePage=rev-1"]), {
  "drafts.homePage": "rev-1",
});
assert.throws(() => readExpectedRevisions(["--expect=drafts.homePage"]), /documentId/);
assert.equal(importClientOptions.perspective, "raw");
assert.equal(importClientOptions.useCdn, false);
assert.equal(isImportRevisionConflict(mutationClientError("documentRevisionIDDoesNotMatchError", "Document has an unexpected revision ID")), true);
assert.equal(
  isImportRevisionConflict(
    mutationClientError(
      "documentReferenceDoesNotExistError",
      'Document "drafts.homePage" references non-existent document "page-951b6c7d0f3d7553f9e85fbddc8e98984843502acfa47b96c797944c21d9eb25"',
    ),
  ),
  false,
);
assert.equal(isImportRevisionConflict(Object.assign(new Error("nope"), { statusCode: 409 })), false);
assert.equal(isImportRevisionConflict(Object.assign(new Error("revision mismatch"), { statusCode: 409 })), false);
assert.equal(readFileSync(path.join(appRoot, "sanity/schemaTypes/index.ts"), "utf8").includes("weak:"), false);

for (const file of ["import-apply.ts", "import-plan.ts", "import-decide.ts", "import-content.ts"]) {
  const sourceText = readFileSync(
    path.join(appRoot, file.endsWith("import-content.ts") ? "scripts" : "lib/cms", file),
    "utf8",
  );
  assert.equal(sourceText.includes("createOrReplace"), false, file);
}

const unresolved = planContentImport(source);
const urgent = documentByPath(unresolved.documents, "/urgent-care-solutions");
assert.equal(urgent.publish, false);
assert.equal(heroOf(urgent).image, undefined);
assert.equal(
  urgent.issues.some((issue) => issue.includes(urgentPath)),
  true,
);
const urgentAsset = unresolved.assets.find((asset) => asset.path === urgentPath);
assert.equal(urgentAsset?.action, "reuse-or-upload");
assert.equal(urgentAsset?.alt, urgentAlt);
assert.equal(urgentAsset?.targets[0]?.sectionKey, heroOf(urgent)._key);
assert.equal(unresolved.assets.filter((asset) => asset.action === "reuse-or-upload").length, 9);
assert.equal(
  unresolved.assets.some((asset) => asset.action === "skip-remote" && asset.targets.length === 0),
  true,
);
assert.equal(JSON.stringify(documentByType(unresolved.documents, "homePage").document).includes("images.unsplash.com"), false);
assert.equal(unresolved.documents.filter((document) => document.type === "practicePage").length, 9);
assert.equal(unresolved.documents.filter((document) => document.type === "policyPage").length, 3);
for (const document of unresolved.documents) {
  if (document.type !== "practicePage") continue;
  const sections = document.document.sections as Array<Record<string, unknown>>;
  for (const section of sections) {
    if (section._type === "productCollection") assert.equal(section.productIds, undefined);
  }
}

const resolvedPlan = planContentImport({
  ...source,
  assets: corpusAssets.map((asset) =>
    asset.path === urgentPath ? { ...asset, assetId: "image-planned" } : asset,
  ),
});
const resolvedUrgent = documentByPath(resolvedPlan.documents, "/urgent-care-solutions");
assert.deepEqual(heroOf(resolvedUrgent).image, {
  _type: "image",
  alt: urgentAlt,
  asset: { _type: "reference", _ref: "image-planned" },
  crop: { _type: "sanity.imageCrop", ...crop },
  hotspot: { _type: "sanity.imageHotspot", ...hotspot },
});
assert.equal(resolvedUrgent.issues.some((issue) => issue.includes(urgentPath)), false);
assert.notEqual(resolvedUrgent.sourceHash, urgent.sourceHash);

const urgentPageId = documentIdForSlug("urgent-care-solutions");
const homeAudience = sectionByType(documentByType(unresolved.documents, "homePage"), "benefits", "audience");
const urgentLink = (homeAudience.items as Array<Record<string, unknown>>).find((item) => item.title === "Urgent care");
assert.deepEqual((urgentLink?.link as { page?: unknown }).page, {
  _type: "reference",
  _ref: urgentPageId,
  _weak: true,
  _strengthenOnPublish: { type: "practicePage" },
});
const homeQuotes = sectionByType(documentByType(unresolved.documents, "homePage"), "testimonials");
const quoteRef = (homeQuotes.items as Array<Record<string, unknown>>)[0];
assert.equal(String(quoteRef?._ref).startsWith("testimonial-"), true);
assert.equal(String(quoteRef?._ref).startsWith("drafts."), false);
assert.equal(quoteRef?._weak, true);
assert.deepEqual(quoteRef?._strengthenOnPublish, { type: "testimonial" });
const practiceQuote = (sectionByType(urgent, "testimonials").items as Array<Record<string, unknown>>)[0];
assert.deepEqual(practiceQuote?._strengthenOnPublish, { type: "testimonial" });
assert.equal(practiceQuote?._weak, true);
for (const ref of referencesIn(unresolved.documents.map((document) => document.document))) {
  assert.equal(ref._ref.startsWith("drafts."), false, ref._ref);
  if (ref._ref.startsWith("image-") || ref._ref.startsWith("file-")) {
    assert.equal(ref._weak, undefined);
    continue;
  }
  assert.equal(ref._weak, true, ref._ref);
  assert.equal(typeof (ref._strengthenOnPublish as { type?: string } | undefined)?.type, "string");
}

const privacyPlan = planContentImport({
  homepage: {
    ...defaultHomepageContent,
    industrySegments: [{ title: "Privacy", href: "/privacy-policy" }],
    testimonials: [],
    partners: [],
  },
  practices: [],
  policies: [{ slug: "privacy-policy", title: "Privacy", html: "<p>Privacy</p>" }],
  assets: [],
});
const privacyAudience = sectionByType(documentByType(privacyPlan.documents, "homePage"), "benefits", "audience");
assert.deepEqual(((privacyAudience.items as Array<Record<string, unknown>>)[0]?.link as { page?: unknown }).page, {
  _type: "reference",
  _ref: documentIdForSlug("privacy-policy"),
  _weak: true,
  _strengthenOnPublish: { type: "policyPage" },
});
const fixturePlan = planContentImport({
  homepage: {
    ...defaultHomepageContent,
    industrySegments: [{ title: "Fixture", href: "/m2-editor-preview" }],
    testimonials: [],
    partners: [],
  },
  practices: [],
  policies: [],
  assets: [],
});
const fixtureAudience = sectionByType(documentByType(fixturePlan.documents, "homePage"), "benefits", "audience");
assert.deepEqual(((fixtureAudience.items as Array<Record<string, unknown>>)[0]?.link as { page?: unknown }).page, {
  _type: "reference",
  _ref: documentIdForSlug("m2-editor-preview"),
});
const unknownPlan = planContentImport({
  homepage: {
    ...defaultHomepageContent,
    industrySegments: [{ title: "Missing", href: "/not-in-the-plan" }],
    testimonials: [],
    partners: [],
  },
  practices: [],
  policies: [],
  assets: [],
});
const unknownHome = documentByType(unknownPlan.documents, "homePage");
const unknownAudience = sectionByType(unknownHome, "benefits", "audience");
assert.equal(((unknownAudience.items as Array<Record<string, unknown>>)[0]?.link), undefined);
assert.equal(
  unknownHome.issues.some((issue) => issue.includes(`omitted unknown link target ${documentIdForSlug("not-in-the-plan")}`)),
  true,
);

const blankAlt = planContentImport({
  homepage: defaultHomepageContent,
  practices: [
    {
      ...defaultPracticeSolutions.find((practice) => practice.slug === "urgent-care-solutions")!,
      heroImageAlt: " ",
    },
  ],
  policies: [],
  assets: [{ path: urgentPath, sha1: "abc", assetId: "image-no-alt" }],
});
const blankPage = documentByPath(blankAlt.documents, "/urgent-care-solutions");
assert.equal(blankPage.issues.includes("Imported image has no alt text."), true);
assert.equal("alt" in (heroOf(blankPage).image as Record<string, unknown>), false);
assert.equal(
  planContentImport({
    homepage: defaultHomepageContent,
    practices: [defaultPracticeSolutions.find((practice) => practice.slug === "urgent-care-solutions")!],
    policies: [],
    assets: [{ path: urgentPath, sha1: "abc", assetId: "image-bad-crop", crop: { top: 0, bottom: Number.NaN, left: 0, right: 0 } }],
  }).documents.find((document) => document.sourcePath === "/urgent-care-solutions")?.issues.some((issue) => issue.includes("crop")),
  true,
);

async function verifyWrites() {
const images = new MemoryImages();
const store = new MemoryStore();
const first = await applyContentImport({
  source,
  images,
  store,
  readBytes: () => Buffer.from("image-bytes"),
});
assert.equal(images.uploads, 9);
assert.equal(first.assets.filter((asset) => asset.action === "uploaded").length, 9);
assert.equal(first.assets.some((asset) => asset.action === "skipped" && asset.reason === "remote"), true);
assert.equal(first.documents.filter((document) => document.action === "create").length, businessCount(unresolved.documents));
assert.equal(first.documents.some((document) => document.action === "skipped-fixture"), true);
assert.equal(store.ids().includes(documentByType(unresolved.documents, "landingPage").publishedId), false);
const urgentSha = corpusAssets.find((asset) => asset.path === urgentPath)?.sha1;
assert.ok(urgentSha);
const storedUrgent = store.body(documentByPath(unresolved.documents, "/urgent-care-solutions").draftId);
assert.deepEqual(heroFromBody(storedUrgent).image, {
  _type: "image",
  alt: urgentAlt,
  asset: { _type: "reference", _ref: `image-${urgentSha}` },
  crop: { _type: "sanity.imageCrop", ...crop },
  hotspot: { _type: "sanity.imageHotspot", ...hotspot },
});
assert.equal(store.mutationNames().includes("createOrReplace"), false);
assert.equal(store.mutationNames().includes("create"), false);
assert.equal(store.mutationNames().includes("createIfNotExists"), true);
for (const ref of referencesIn(store.bodies())) {
  assert.equal(ref._ref.startsWith("drafts."), false, ref._ref);
  if (ref._ref.startsWith("image-") || ref._ref.startsWith("file-")) {
    assert.equal(ref._weak, undefined, ref._ref);
    continue;
  }
  assert.equal(ref._weak, true, ref._ref);
  const strengthened = ref._strengthenOnPublish as { type?: string } | undefined;
  assert.equal(strengthened?.type === "practicePage" || strengthened?.type === "testimonial" || strengthened?.type === "partner", true, ref._ref);
}
assert.equal(first.documents.some((document) => document.action === "conflict"), false);

const mutateCount = store.mutates;
const second = await applyContentImport({
  source,
  images,
  store,
  readBytes: () => Buffer.from("image-bytes"),
});
assert.equal(images.uploads, 9);
assert.equal(second.assets.filter((asset) => asset.action === "reused").length, 9);
assert.equal(second.documents.filter((document) => document.action === "skip").length, businessCount(unresolved.documents));
assert.equal(store.mutates, mutateCount);
assert.equal(new Set(store.ids()).size, store.ids().length);

const partialImages = new MemoryImages();
const partialStore = new MemoryStore();
partialStore.failAfterMutates = 3;
await assert.rejects(
  () => applyContentImport({ source, images: partialImages, store: partialStore, readBytes: () => Buffer.from("retry") }),
  /interrupted/,
);
assert.equal(partialStore.ids().length, 3);
assert.equal(partialImages.uploads, 9);
partialStore.failAfterMutates = Number.POSITIVE_INFINITY;
const resumed = await applyContentImport({
  source,
  images: partialImages,
  store: partialStore,
  readBytes: () => Buffer.from("retry"),
});
assert.equal(partialImages.uploads, 9);
assert.equal(resumed.documents.filter((document) => document.action === "create").length, businessCount(unresolved.documents) - 3);
assert.equal(resumed.documents.filter((document) => document.action === "skip").length, 3);
assert.equal(partialStore.ids().length, businessCount(unresolved.documents));

const quote = documentByType(unresolved.documents, "testimonial");
const editorStore = new MemoryStore();
editorStore.seed({
  _id: quote.draftId,
  _rev: "editor-rev",
  provenance: { sourceHash: "editor-hash" },
  body: { editorNote: "keep the editor draft", quote: "changed by the editor" },
});
const editorRun = await applyContentImport({
  source,
  images: new MemoryImages(),
  store: editorStore,
  readBytes: () => Buffer.from("editor"),
});
assert.equal(editorRun.documents.find((document) => document.id === quote.draftId)?.action, "conflict");
assert.equal(editorStore.body(quote.draftId).editorNote, "keep the editor draft");
assert.equal(editorStore.body(quote.draftId).quote, "changed by the editor");

const home = documentByType(unresolved.documents, "homePage");
const publishedStore = new MemoryStore();
publishedStore.seed({
  _id: home.publishedId,
  _rev: "published-rev",
  provenance: { sourceHash: "published-edit" },
  body: { title: "Editor title" },
});
const publishedRun = await applyContentImport({
  source,
  images: new MemoryImages(),
  store: publishedStore,
  readBytes: () => Buffer.from("published"),
});
assert.equal(publishedRun.documents.find((document) => document.id === home.publishedId)?.action, "conflict");
assert.equal(publishedStore.body(home.publishedId).title, "Editor title");
assert.equal(publishedStore.ids().includes(home.draftId), false);

const publishedRevisionRun = await applyContentImport({
  source,
  images: new MemoryImages(),
  store: publishedStore,
  readBytes: () => Buffer.from("published"),
  expectedRevisions: { [home.publishedId]: "published-rev" },
});
assert.equal(publishedRevisionRun.documents.find((document) => document.id === home.publishedId)?.action, "conflict");
assert.equal(publishedStore.body(home.publishedId).title, "Editor title");
assert.equal(publishedStore.patchedIds.includes(home.publishedId), false);

const staleStore = new MemoryStore();
staleStore.seed({
  _id: home.publishedId,
  _rev: "published-rev",
  provenance: { sourceHash: "published-edit" },
  body: { title: "Editor title" },
});
const staleRun = await applyContentImport({
  source,
  images: new MemoryImages(),
  store: staleStore,
  readBytes: () => Buffer.from("stale"),
  expectedRevisions: { [home.publishedId]: "stale-rev" },
});
assert.equal(staleRun.documents.find((document) => document.id === home.publishedId)?.action, "conflict");
assert.equal(staleStore.body(home.publishedId).title, "Editor title");
assert.equal(staleStore.patchedIds.includes(home.publishedId), false);

const updateStore = new MemoryStore();
updateStore.seed({
  _id: home.draftId,
  _rev: "draft-rev",
  provenance: { sourceHash: "published-edit" },
  body: { title: "Editor title", editorNote: "left in place" },
});
const updateRun = await applyContentImport({
  source,
  images: new MemoryImages(),
  store: updateStore,
  readBytes: () => Buffer.from("update"),
  expectedRevisions: { [home.draftId]: "draft-rev" },
});
assert.equal(updateRun.documents.find((document) => document.id === home.draftId)?.action, "update");
assert.equal(updateStore.body(home.draftId).title, "Home");
assert.equal(updateStore.body(home.draftId).editorNote, "left in place");
assert.equal(
  (updateStore.body(home.draftId).provenance as { sourceHash: string }).sourceHash,
  home.sourceHash,
);
assert.equal(updateStore.revisionGuards.get(home.draftId), "draft-rev");

const racedStore = new MemoryStore();
racedStore.rejectRevision = "draft-rev";
racedStore.seed({
  _id: home.draftId,
  _rev: "draft-rev",
  provenance: { sourceHash: "published-edit" },
  body: { title: "Editor title" },
});
const racedRun = await applyContentImport({
  source,
  images: new MemoryImages(),
  store: racedStore,
  readBytes: () => Buffer.from("race"),
  expectedRevisions: { [home.draftId]: "draft-rev" },
});
assert.equal(racedRun.documents.find((document) => document.id === home.draftId)?.action, "conflict");
assert.equal(racedStore.body(home.draftId).title, "Editor title");

const lostStore = new MemoryStore();
lostStore.loseCreateTo = {
  _id: quote.draftId,
  _rev: "other-writer",
  provenance: { sourceHash: "other-writer" },
  body: { quote: "other writer" },
};
const lostRun = await applyContentImport({
  source,
  images: new MemoryImages(),
  store: lostStore,
  readBytes: () => Buffer.from("lost"),
});
assert.equal(lostRun.documents.find((document) => document.id === quote.draftId)?.action, "conflict");
assert.equal(lostStore.body(quote.draftId).quote, "other writer");

const practice = defaultPracticeSolutions.find((entry) => entry.slug === "urgent-care-solutions");
assert.ok(practice);
const winnerImages = new SplitImages();
const winnerStore = new MemoryStore();
const winnerPlan = planContentImport({
  homepage: defaultHomepageContent,
  practices: [practice],
  policies: [],
  assets: [{ path: urgentPath, sha1: "same-bytes", assetId: "image-winner" }],
});
await applyContentImport({
  source: {
    homepage: defaultHomepageContent,
    practices: [practice],
    policies: [],
    assets: [{ path: urgentPath, sha1: "same-bytes" }],
  },
  images: winnerImages,
  store: winnerStore,
  readBytes: () => Buffer.from("same-bytes"),
});
assert.equal(winnerImages.uploads, 1);
assert.equal(
  (heroFromBody(winnerStore.body(documentByPath(winnerPlan.documents, "/urgent-care-solutions").draftId)).image as {
    asset: { _ref: string };
  }).asset._ref,
  "image-winner",
);

const droppedImages = new DroppedUpload();
const droppedStore = new MemoryStore();
await applyContentImport({
  source: {
    homepage: defaultHomepageContent,
    practices: [practice],
    policies: [],
    assets: [{ path: urgentPath, sha1: "kept-bytes" }],
  },
  images: droppedImages,
  store: droppedStore,
  readBytes: () => Buffer.from("kept-bytes"),
});
assert.equal(droppedImages.uploads, 1);
assert.equal(
  (heroFromBody(droppedStore.body(documentByPath(winnerPlan.documents, "/urgent-care-solutions").draftId)).image as {
    asset: { _ref: string };
  }).asset._ref,
  "image-kept",
);

const missing = await applyContentImport({
  source: {
    homepage: defaultHomepageContent,
    practices: [practice],
    policies: [],
    assets: [{ path: urgentPath, sha1: "missing-bytes" }],
  },
  images: new MemoryImages(),
  store: new MemoryStore(),
  readBytes: () => null,
});
assert.equal(missing.assets.find((asset) => asset.path === urgentPath)?.reason, "missing-bytes");
assert.equal(missing.documents.find((document) => document.type === "practicePage")?.action, "create");

const createMutations = mutationsForImportWrite(
  decideImportWrite({
    publishedId: urgent.publishedId,
    draftId: urgent.draftId,
    publish: false,
    sourceHash: urgent.sourceHash,
    published: null,
    draft: null,
  }),
  urgent,
);
assert.equal(Object.hasOwn(createMutations[0] ?? {}, "createIfNotExists"), true);
const updateMutations = mutationsForImportWrite(
  { action: "update", id: urgent.draftId, rev: "expected-rev" },
  urgent,
);
assert.equal(
  updateMutations[0] && "patch" in updateMutations[0] && updateMutations[0].patch.ifRevisionID,
  "expected-rev",
);

const calls: string[] = [];
const adapters = sanityImportAdapters({
  async fetch(query: string, params: Record<string, unknown>): Promise<unknown> {
    calls.push(`${query} ${JSON.stringify(params)}`);
    if (query.includes("sha1hash")) return { _id: "image-found" };
    return [{ _id: "drafts.homePage", _rev: "rev", provenance: { sourceHash: "hash" } }];
  },
  async mutate(mutations) {
    calls.push(JSON.stringify(mutations));
  },
  assets: {
    async upload(_kind, _body, options) {
      calls.push(`upload ${options?.filename ?? ""}`);
      return { _id: "image-uploaded" };
    },
  },
});
assert.deepEqual(await adapters.images.findBySha1("abc"), { _id: "image-found" });
assert.equal((await adapters.store.fetchByIds(["drafts.homePage"])).length, 1);
await adapters.store.mutate([{ createIfNotExists: { _id: "drafts.homePage", _type: "homePage" } }]);
assert.deepEqual(await adapters.images.upload({ bytes: Buffer.from("x"), filename: "room.jpg", contentType: "image/jpeg", sha1: "abc" }), {
  _id: "image-uploaded",
});
assert.equal(calls.some((call) => call.includes("sanity.imageAsset") && call.includes("abc")), true);
assert.equal(calls.some((call) => call.includes("_id in $ids")), true);
assert.equal(calls.some((call) => call.includes("createIfNotExists")), true);
assert.equal(calls.some((call) => call.includes("upload room.jpg")), true);

console.log("import apply checks passed");
}

function documentByType(documents: PlannedDocument[], type: string): PlannedDocument {
  const document = documents.find((entry) => entry.type === type);
  assert.ok(document);
  return document;
}

function documentByPath(documents: PlannedDocument[], sourcePath: string): PlannedDocument {
  const document = documents.find((entry) => entry.sourcePath === sourcePath);
  assert.ok(document);
  return document;
}

function mutationClientError(type: string, description: string): ClientError {
  return new ClientError({
    statusCode: 409,
    headers: {},
    method: "POST",
    url: "https://ls1p5cep.api.sanity.io/v2026-02-01/data/mutate/development",
    body: {
      error: {
        type: "mutationError",
        description: "Mutation failed",
        items: [{ error: { type, description } }],
      },
    },
  });
}

function sectionByType(document: PlannedDocument, type: string, variant?: string): Record<string, unknown> {
  const sections = document.document.sections as Array<Record<string, unknown>>;
  const section = sections.find((entry) => entry._type === type && (variant === undefined || entry.variant === variant));
  assert.ok(section);
  return section;
}

type StoredReference = { _ref: string; _weak?: boolean; _strengthenOnPublish?: unknown };

function referencesIn(value: unknown, found: StoredReference[] = []): StoredReference[] {
  if (Array.isArray(value)) {
    for (const entry of value) referencesIn(entry, found);
    return found;
  }
  if (!value || typeof value !== "object") return found;
  const record = value as Record<string, unknown>;
  if (record._type === "reference" && typeof record._ref === "string") found.push(record as StoredReference);
  for (const entry of Object.values(record)) referencesIn(entry, found);
  return found;
}

function missingStrongReference(value: unknown, ids: ReadonlySet<string>): string | null {
  for (const ref of referencesIn(value)) {
    if (ref._weak === true) continue;
    if (ref._ref.startsWith("image-") || ref._ref.startsWith("file-")) continue;
    if (!ids.has(ref._ref)) return ref._ref;
  }
  return null;
}

function heroOf(document: PlannedDocument): Record<string, unknown> {
  return heroFromBody(document.document);
}

function heroFromBody(body: Record<string, unknown>): Record<string, unknown> {
  const sections = body.sections as Array<Record<string, unknown>>;
  const hero = sections.find((section) => section._type === "hero");
  assert.ok(hero);
  return hero;
}

function businessCount(documents: PlannedDocument[]): number {
  return documents.filter((document) => !document.publish).length;
}

class MemoryImages implements ImageAssetClient {
  readonly bySha1 = new Map<string, string>();
  uploads = 0;

  async findBySha1(sha1: string) {
    const id = this.bySha1.get(sha1);
    return id ? { _id: id } : null;
  }

  async upload(asset: AssetUpload) {
    this.uploads += 1;
    const existing = this.bySha1.get(asset.sha1);
    if (existing) return { _id: existing };
    const id = `image-${asset.sha1}`;
    this.bySha1.set(asset.sha1, id);
    return { _id: id };
  }
}

class SplitImages implements ImageAssetClient {
  uploads = 0;
  private stored: { _id: string } | null = null;

  async findBySha1() {
    return this.stored;
  }

  async upload() {
    this.uploads += 1;
    this.stored = { _id: "image-winner" };
    return { _id: "image-loser" };
  }
}

class DroppedUpload implements ImageAssetClient {
  uploads = 0;
  private stored: { _id: string } | null = null;

  async findBySha1() {
    return this.stored;
  }

  async upload(): Promise<{ _id: string }> {
    this.uploads += 1;
    this.stored = { _id: "image-kept" };
    throw new Error("response lost");
  }
}

type Seed = {
  _id: string;
  _rev: string;
  provenance: { sourceHash?: string | null } | null;
  body: Record<string, unknown>;
};

class MemoryStore {
  readonly docs = new Map<string, Seed>();
  readonly revisionGuards = new Map<string, string>();
  readonly patchedIds: string[] = [];
  mutates = 0;
  failAfterMutates = Number.POSITIVE_INFINITY;
  rejectRevision: string | null = null;
  loseCreateTo: Seed | null = null;
  private names: string[] = [];

  ids(): string[] {
    return [...this.docs.keys()];
  }

  body(id: string): Record<string, unknown> {
    const document = this.docs.get(id);
    assert.ok(document);
    return document.body;
  }

  bodies(): Array<Record<string, unknown>> {
    return [...this.docs.values()].map((document) => document.body);
  }

  mutationNames(): string[] {
    return this.names;
  }

  seed(document: Seed) {
    this.docs.set(document._id, {
      ...document,
      body: { ...document.body, provenance: document.provenance },
    });
  }

  async fetchByIds(ids: string[]): Promise<StoredImportDocument[]> {
    return ids.flatMap((id) => {
      const document = this.docs.get(id);
      return document
        ? [{ _id: document._id, _rev: document._rev, provenance: document.provenance }]
        : [];
    });
  }

  async mutate(mutations: Mutation[]) {
    this.mutates += 1;
    if (this.mutates > this.failAfterMutates) throw new Error("interrupted");
    for (const mutation of mutations) {
      const name = Object.keys(mutation)[0] ?? "";
      this.names.push(name);
      if ("createIfNotExists" in mutation) {
        const document = mutation.createIfNotExists as Record<string, unknown>;
        const id = String(document._id);
        if (this.loseCreateTo?._id === id) {
          this.docs.set(id, this.loseCreateTo);
          continue;
        }
        if (this.docs.has(id)) continue;
        const missing = missingStrongReference(document, new Set(this.docs.keys()));
        if (missing) {
          throw mutationClientError(
            "documentReferenceDoesNotExistError",
            `Document "${id}" references non-existent document "${missing}"`,
          );
        }
        this.docs.set(id, {
          _id: id,
          _rev: `created-${this.docs.size + 1}`,
          provenance: (document.provenance as Seed["provenance"]) ?? null,
          body: document,
        });
        continue;
      }
      if ("patch" in mutation && "id" in mutation.patch && typeof mutation.patch.id === "string") {
        const id = mutation.patch.id;
        const current = this.docs.get(id);
        if (!current || current._rev !== mutation.patch.ifRevisionID || current._rev === this.rejectRevision) {
          throw mutationClientError("documentRevisionIDDoesNotMatchError", `Document "${id}" has an unexpected revision ID`);
        }
        const set = (mutation.patch.set ?? {}) as Record<string, unknown>;
        const missing = missingStrongReference({ ...current.body, ...set }, new Set(this.docs.keys()));
        if (missing) {
          throw mutationClientError(
            "documentReferenceDoesNotExistError",
            `Document "${id}" references non-existent document "${missing}"`,
          );
        }
        this.patchedIds.push(id);
        this.revisionGuards.set(id, mutation.patch.ifRevisionID ?? "");
        this.docs.set(id, {
          _id: current._id,
          _rev: `${current._rev}-next`,
          provenance: (set.provenance as Seed["provenance"]) ?? current.provenance,
          body: { ...current.body, ...set },
        });
        continue;
      }
      throw new Error(`unexpected mutation ${name}`);
    }
  }
}

await verifyWrites();
