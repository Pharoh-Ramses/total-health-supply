import type { Mutation } from "next-sanity";

export type StoredImportDocument = {
  _id: string;
  _rev: string;
  provenance?: { sourceHash?: string | null } | null;
};

export type ImportDecision =
  | { action: "create"; id: string }
  | { action: "skip"; id: string }
  | { action: "conflict"; id: string; rev: string }
  | { action: "update"; id: string; rev: string };

export type ImportDeleteDecision =
  | { action: "already-unpublished"; id: string }
  | { action: "conflict"; id: string; rev: string }
  | { action: "delete"; id: string; mutations: [Mutation, Mutation] };

export function decideImportDelete(input: {
  publishedId: string;
  sourceHash: string;
  expectedRevision: string | undefined;
  published: StoredImportDocument | null;
  draft: StoredImportDocument | null;
}): ImportDeleteDecision {
  if (input.draft) {
    return { action: "conflict", id: input.draft._id, rev: input.draft._rev };
  }
  const published = input.published;
  if (!published) return { action: "already-unpublished", id: input.publishedId };
  if (
    published._id !== input.publishedId ||
    !input.expectedRevision ||
    published._rev !== input.expectedRevision ||
    published.provenance?.sourceHash !== input.sourceHash
  ) {
    return { action: "conflict", id: published._id, rev: published._rev };
  }
  return {
    action: "delete",
    id: published._id,
    mutations: [
      {
        patch: {
          id: published._id,
          ifRevisionID: input.expectedRevision,
          set: { "provenance.sourceHash": input.sourceHash },
        },
      },
      { delete: { id: published._id } },
    ],
  };
}

export function decideImportWrite(input: {
  publishedId: string;
  draftId: string;
  publish: boolean;
  sourceHash: string;
  published: StoredImportDocument | null;
  draft: StoredImportDocument | null;
  expectedRevision?: string | null;
}): ImportDecision {
  const existing = input.draft ?? input.published;
  if (!existing) {
    return {
      action: "create",
      id: input.publish ? input.publishedId : input.draftId,
    };
  }
  if (existing.provenance?.sourceHash === input.sourceHash) {
    return { action: "skip", id: existing._id };
  }
  if (
    input.expectedRevision &&
    input.expectedRevision === existing._rev &&
    existing._id === (input.publish ? input.publishedId : input.draftId)
  ) {
    return { action: "update", id: existing._id, rev: existing._rev };
  }
  return { action: "conflict", id: existing._id, rev: existing._rev };
}
