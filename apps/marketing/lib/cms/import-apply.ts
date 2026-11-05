import type { Mutation } from "next-sanity";

import {
  decideImportWrite,
  type ImportDecision,
  type StoredImportDocument,
} from "@/lib/cms/import-decide";
import {
  planContentImport,
  type AssetImportSource,
  type HomepageImportSource,
  type PlannedAsset,
  type PlannedDocument,
  type PolicyImportSource,
} from "@/lib/cms/import-plan";
import type { PracticeSolutionPage } from "@/lib/content/practice-solution-types";

export const importClientOptions = {
  apiVersion: "2026-02-01",
  perspective: "raw" as const,
  useCdn: false,
};

export type AssetUpload = {
  bytes: Buffer;
  filename: string;
  contentType: string;
  sha1: string;
};

export type ImageAssetClient = {
  findBySha1(sha1: string): Promise<{ _id: string } | null>;
  upload(asset: AssetUpload): Promise<{ _id: string }>;
};

export type DocumentStore = {
  fetchByIds(ids: string[]): Promise<StoredImportDocument[]>;
  mutate(mutations: Mutation[]): Promise<void>;
};

export type AssetResolution = {
  path: string;
  action: "reused" | "uploaded" | "skipped";
  assetId?: string;
  reason?: string;
};

export type DocumentWrite = {
  id: string;
  type: string;
  action: "create" | "skip" | "conflict" | "update" | "skipped-fixture";
  rev?: string;
  sourceHash: string;
};

export type ContentImportExecution = {
  documents: DocumentWrite[];
  assets: AssetResolution[];
};

export type ContentImportSource = {
  homepage: HomepageImportSource;
  practices: PracticeSolutionPage[];
  policies: PolicyImportSource[];
  assets?: AssetImportSource[];
};

type ImportSanityClient = {
  fetch(query: string, params: Record<string, unknown>): Promise<unknown>;
  mutate(mutations: Mutation[], options?: { visibility?: "sync" | "async" }): Promise<unknown>;
  assets: {
    upload(
      kind: "image",
      body: Buffer,
      options?: { filename?: string; contentType?: string },
    ): Promise<{ _id: string }>;
  };
};

export function sanityImportAdapters(client: ImportSanityClient): {
  images: ImageAssetClient;
  store: DocumentStore;
} {
  return {
    images: {
      async findBySha1(sha1) {
        const existing = (await client.fetch(
          '*[_type == "sanity.imageAsset" && sha1hash == $sha1][0]{_id}',
          { sha1 },
        )) as { _id?: string } | null;
        return existing?._id ? { _id: existing._id } : null;
      },
      async upload(asset) {
        const uploaded = await client.assets.upload("image", asset.bytes, {
          filename: asset.filename,
          contentType: asset.contentType,
        });
        return { _id: uploaded._id };
      },
    },
    store: {
      async fetchByIds(ids) {
        if (ids.length === 0) return [];
        const documents = (await client.fetch("*[_id in $ids]{_id,_rev,provenance}", {
          ids,
        })) as StoredImportDocument[] | null;
        return documents ?? [];
      },
      async mutate(mutations) {
        if (mutations.length === 0) return;
        await client.mutate(mutations, { visibility: "sync" });
      },
    },
  };
}

export function mutationsForImportWrite(
  decision: ImportDecision,
  planned: PlannedDocument,
): Mutation[] {
  if (decision.action === "create") {
    return [
      {
        createIfNotExists: withoutEmpty({
          ...planned.document,
          _id: decision.id,
          _type: planned.type,
        }),
      } as Mutation,
    ];
  }
  if (decision.action === "update") {
    const fields = { ...planned.document };
    delete fields._type;
    return [
      {
        patch: {
          id: decision.id,
          ifRevisionID: decision.rev,
          set: withoutEmpty(fields),
        },
      } as Mutation,
    ];
  }
  return [];
}

export async function applyContentImport(input: {
  source: ContentImportSource;
  images: ImageAssetClient;
  store: DocumentStore;
  readBytes: (path: string) => Buffer | null;
  expectedRevisions?: Readonly<Record<string, string>>;
}): Promise<ContentImportExecution> {
  const preview = planContentImport(input.source);
  const assets = await resolveAssets(preview.assets, input.images, input.readBytes);
  const resolvedIds = new Map(
    assets.flatMap((asset) => (asset.assetId ? [[asset.path, asset.assetId] as const] : [])),
  );
  const planned = planContentImport({
    ...input.source,
    assets: (input.source.assets ?? []).map((asset) => ({
      ...asset,
      assetId: resolvedIds.get(asset.path) ?? asset.assetId,
    })),
  });
  const documents: DocumentWrite[] = [];
  for (const document of planned.documents) {
    if (document.publish) {
      documents.push({
        id: document.publishedId,
        type: document.type,
        action: "skipped-fixture",
        sourceHash: document.sourceHash,
      });
      continue;
    }
    documents.push(await writeDocument(document, input.store, input.expectedRevisions ?? {}));
  }
  return { documents, assets };
}

export function importMode(argv: string[]): "dry-run" | "apply" {
  return argv.includes("--apply") ? "apply" : "dry-run";
}

export function readExpectedRevisions(argv: string[]): Record<string, string> {
  const revisions: Record<string, string> = {};
  for (const argument of argv) {
    if (!argument.startsWith("--expect=")) continue;
    const value = argument.slice("--expect=".length);
    const split = value.indexOf("=");
    if (split <= 0 || !value.slice(split + 1)) {
      throw new Error("--expect=<documentId>=<revision> authorizes one update.");
    }
    revisions[value.slice(0, split)] = value.slice(split + 1);
  }
  return revisions;
}

export function contentTypeFor(filename: string): string {
  const extension = filename.split(".").pop()?.toLowerCase();
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  if (extension === "gif") return "image/gif";
  return "image/jpeg";
}

const REVISION_MISMATCH = "documentRevisionIDDoesNotMatchError";

export function isImportRevisionConflict(error: unknown): boolean {
  return mutationItems(error).some((item) => item.type === REVISION_MISMATCH);
}

function mutationItems(error: unknown): Array<{ type: string }> {
  const body = mutationErrorBody(error);
  if (!body || body.type !== "mutationError" || !Array.isArray(body.items)) return [];
  return body.items.flatMap((item) => {
    if (!item || typeof item !== "object" || !("error" in item)) return [];
    const entry = item.error;
    if (!entry || typeof entry !== "object" || !("type" in entry)) return [];
    return typeof entry.type === "string" ? [{ type: entry.type }] : [];
  });
}

function mutationErrorBody(error: unknown): { type?: unknown; items?: unknown[] } | null {
  if (!error || typeof error !== "object") return null;
  const record = error as { details?: unknown; response?: { body?: unknown } };
  if (isErrorRecord(record.details)) return record.details;
  const body = record.response?.body;
  if (!body || typeof body !== "object" || !("error" in body)) return null;
  return isErrorRecord(body.error) ? body.error : null;
}

function isErrorRecord(value: unknown): value is { type?: unknown; items?: unknown[] } {
  return Boolean(value) && typeof value === "object";
}

async function resolveAssets(
  assets: PlannedAsset[],
  images: ImageAssetClient,
  readBytes: (path: string) => Buffer | null,
): Promise<AssetResolution[]> {
  const resolutions: AssetResolution[] = [];
  for (const asset of assets) {
    resolutions.push(await resolveAsset(asset, images, readBytes));
  }
  return resolutions;
}

async function resolveAsset(
  asset: PlannedAsset,
  images: ImageAssetClient,
  readBytes: (path: string) => Buffer | null,
): Promise<AssetResolution> {
  if (asset.action === "skip-remote") {
    return { path: asset.path, action: "skipped", reason: "remote" };
  }
  if (!asset.sha1) {
    return { path: asset.path, action: "skipped", reason: "missing-sha1" };
  }
  const sha1 = asset.sha1;
  const existing = await images.findBySha1(sha1);
  if (existing?._id) return { path: asset.path, action: "reused", assetId: existing._id };
  const bytes = readBytes(asset.path);
  if (!bytes) return { path: asset.path, action: "skipped", reason: "missing-bytes" };
  const filename = asset.path.split("/").pop() || "image";
  try {
    const uploaded = await images.upload({
      bytes,
      filename,
      contentType: contentTypeFor(filename),
      sha1,
    });
    const winner = await images.findBySha1(sha1);
    const assetId = winner?._id ?? uploaded._id;
    return {
      path: asset.path,
      action: winner && winner._id !== uploaded._id ? "reused" : "uploaded",
      assetId,
    };
  } catch (error) {
    const winner = await images.findBySha1(sha1);
    if (winner?._id) return { path: asset.path, action: "reused", assetId: winner._id };
    throw error;
  }
}

async function writeDocument(
  planned: PlannedDocument,
  store: DocumentStore,
  expectedRevisions: Readonly<Record<string, string>>,
): Promise<DocumentWrite> {
  const loaded = await store.fetchByIds([planned.publishedId, planned.draftId]);
  const published = loaded.find((document) => document._id === planned.publishedId) ?? null;
  const draft = loaded.find((document) => document._id === planned.draftId) ?? null;
  const existing = draft ?? published;
  const decision = decideImportWrite({
    publishedId: planned.publishedId,
    draftId: planned.draftId,
    publish: planned.publish,
    sourceHash: planned.sourceHash,
    published,
    draft,
    expectedRevision: existing ? expectedRevisions[existing._id] : undefined,
  });
  if (decision.action === "skip" || decision.action === "conflict") {
    return {
      id: decision.id,
      type: planned.type,
      action: decision.action,
      rev: decision.action === "conflict" ? decision.rev : existing?._rev,
      sourceHash: planned.sourceHash,
    };
  }
  try {
    await store.mutate(mutationsForImportWrite(decision, planned));
  } catch (error) {
    if (!isImportRevisionConflict(error)) throw error;
    const current = await store.fetchByIds([decision.id]);
    return {
      id: decision.id,
      type: planned.type,
      action: "conflict",
      rev: current[0]?._rev,
      sourceHash: planned.sourceHash,
    };
  }
  // createIfNotExists is a no-op when another writer won. Re-read before reporting success.
  const after = await store.fetchByIds([decision.id]);
  const stored = after[0] ?? null;
  if (stored?.provenance?.sourceHash === planned.sourceHash) {
    return {
      id: stored._id,
      type: planned.type,
      action: decision.action,
      rev: stored._rev,
      sourceHash: planned.sourceHash,
    };
  }
  return {
    id: stored?._id ?? decision.id,
    type: planned.type,
    action: "conflict",
    rev: stored?._rev,
    sourceHash: planned.sourceHash,
  };
}

function withoutEmpty(value: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (entry === undefined) continue;
    output[key] = emptyChildren(entry);
  }
  return output;
}

function emptyChildren(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(emptyChildren);
  if (!value || typeof value !== "object") return value;
  return withoutEmpty(value as Record<string, unknown>);
}
