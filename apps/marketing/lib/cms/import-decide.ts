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
    input.expectedRevision === existing._rev
  ) {
    return { action: "update", id: existing._id, rev: existing._rev };
  }
  return { action: "conflict", id: existing._id, rev: existing._rev };
}
