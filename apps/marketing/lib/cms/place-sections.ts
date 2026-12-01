import type { Mutation } from "next-sanity";

import { isImportRevisionConflict } from "@/lib/cms/import-apply";
import type { PlannedDocument } from "@/lib/cms/import-plan";

export type PlannedSection = Record<string, unknown> & {
  _key: string;
  _type: string;
};

export type PlannedIntakeFormSection = PlannedSection & {
  _type: "intakeForm";
  formKind: string;
};

export type LiveSection = {
  _key?: string | null;
  _type?: string | null;
};

export type SectionInsertOp =
  | {
      position: "after";
      anchorKey: string;
      section: PlannedIntakeFormSection;
    }
  | {
      position: "before";
      anchorKey: string;
      section: PlannedIntakeFormSection;
    }
  | {
      position: "append";
      anchorKey: null;
      section: PlannedIntakeFormSection;
    };

export type LivePlacementDocument = {
  _id: string;
  _rev: string;
  _type?: string | null;
  slug?: string | null;
  sections?: LiveSection[] | null;
};

export type PlacementStore = {
  fetchByIds(ids: string[]): Promise<LivePlacementDocument[]>;
  mutate(mutations: Mutation[]): Promise<void>;
};

export type ReportedInsertOp = {
  sectionKey: string;
  formKind: string;
  anchor: string | null;
  position: "after" | "before" | "append";
};

export type DocumentPlacementReport = {
  id: string;
  isDraft: boolean;
  type: string;
  slug: string | null;
  sourcePath: string;
  rev: string;
  action: "dry-run" | "noop" | "patched" | "conflict";
  ops: ReportedInsertOp[];
  error?: string;
};

export type IntakeFormPlacementResult = {
  mode: "dry-run" | "apply";
  counts: {
    plannedTargets: number;
    existingDocuments: number;
    drafts: number;
    documentsWithOps: number;
    totalOps: number;
    patched: number;
    noop: number;
    conflicts: number;
    missingTargets: number;
  };
  missingTargets: string[];
  documents: DocumentPlacementReport[];
};

type PlacementSanityClient = {
  fetch(query: string, params: Record<string, unknown>): Promise<unknown>;
  mutate(mutations: Mutation[], options?: { visibility?: "sync" | "async" }): Promise<unknown>;
};

export function isPlannedSection(value: unknown): value is PlannedSection {
  if (!value || typeof value !== "object") return false;
  const candidate = value as { _key?: unknown; _type?: unknown };
  return typeof candidate._key === "string" && typeof candidate._type === "string";
}

export function isPlannedIntakeFormSection(
  section: PlannedSection,
): section is PlannedIntakeFormSection {
  return section._type === "intakeForm" && typeof section.formKind === "string";
}

export function plannedSectionsOf(document: PlannedDocument): PlannedSection[] {
  const sections = document.document.sections;
  if (!Array.isArray(sections)) return [];
  return sections.filter(isPlannedSection);
}

export function plannedDocumentsWithIntakeForms(
  documents: readonly PlannedDocument[],
): PlannedDocument[] {
  return documents.filter((document) =>
    plannedSectionsOf(document).some(isPlannedIntakeFormSection),
  );
}

export function planIntakeFormInsertions(
  plannedSections: readonly PlannedSection[],
  liveSections: readonly LiveSection[],
): SectionInsertOp[] {
  const availableKeys = new Set<string>();
  for (const section of liveSections) {
    if (typeof section._key === "string" && section._key.length > 0) {
      availableKeys.add(section._key);
    }
  }

  const ops: SectionInsertOp[] = [];
  for (let index = 0; index < plannedSections.length; index += 1) {
    const section = plannedSections[index];
    if (!section || !isPlannedIntakeFormSection(section)) continue;
    if (availableKeys.has(section._key)) continue;

    const precedingAnchor = nearestExistingKey(plannedSections, index - 1, -1, availableKeys);
    if (precedingAnchor !== null) {
      ops.push({ position: "after", anchorKey: precedingAnchor, section });
    } else {
      const followingAnchor = nearestExistingKey(plannedSections, index + 1, 1, availableKeys);
      if (followingAnchor !== null) {
        ops.push({ position: "before", anchorKey: followingAnchor, section });
      } else {
        ops.push({ position: "append", anchorKey: null, section });
      }
    }
    availableKeys.add(section._key);
  }
  return ops;
}

export function applySectionInsertOps<T extends LiveSection>(
  liveSections: readonly T[],
  ops: readonly SectionInsertOp[],
): Array<T | PlannedIntakeFormSection> {
  const next: Array<T | PlannedIntakeFormSection> = [...liveSections];
  for (const op of ops) {
    if (op.position === "append") {
      next.push(op.section);
      continue;
    }
    const anchorIndex = next.findIndex((section) => section._key === op.anchorKey);
    if (anchorIndex === -1) {
      throw new Error(`Anchor section "${op.anchorKey}" was not found.`);
    }
    const insertIndex = op.position === "after" ? anchorIndex + 1 : anchorIndex;
    next.splice(insertIndex, 0, op.section);
  }
  return next;
}

export function mutationsForSectionInsertOps(
  documentId: string,
  revision: string,
  ops: readonly SectionInsertOp[],
): Mutation[] {
  if (ops.length === 0) return [];
  if (!revision) {
    throw new Error(`Missing revision ID for document "${documentId}".`);
  }
  return ops.map((op, index) => {
    const revisionGuard = index === 0 ? { ifRevisionID: revision } : {};
    if (op.position === "append") {
      return {
        patch: {
          id: documentId,
          ...revisionGuard,
          setIfMissing: { sections: [] },
          insert: {
            after: "sections[-1]",
            items: [op.section],
          },
        },
      } as Mutation;
    }
    const selector = `sections[_key==${JSON.stringify(op.anchorKey)}]`;
    return {
      patch: {
        id: documentId,
        ...revisionGuard,
        insert:
          op.position === "after"
            ? { after: selector, items: [op.section] }
            : { before: selector, items: [op.section] },
      },
    } as Mutation;
  });
}

export function sanityPlacementStore(client: PlacementSanityClient): PlacementStore {
  return {
    async fetchByIds(ids) {
      if (ids.length === 0) return [];
      const documents = (await client.fetch(
        '*[_id in $ids]{_id,_rev,_type,"slug":slug.current,sections[]{_key,_type}}',
        { ids },
      )) as LivePlacementDocument[] | null;
      return documents ?? [];
    },
    async mutate(mutations) {
      if (mutations.length === 0) return;
      await client.mutate(mutations, { visibility: "sync" });
    },
  };
}

export async function placeIntakeForms(input: {
  documents: readonly PlannedDocument[];
  store: PlacementStore;
  mode: "dry-run" | "apply";
}): Promise<IntakeFormPlacementResult> {
  const targets = plannedDocumentsWithIntakeForms(input.documents);
  const candidateIds = targets.flatMap((document) => [document.publishedId, document.draftId]);
  const loaded = await input.store.fetchByIds(candidateIds);
  const byId = new Map(loaded.map((document) => [document._id, document]));

  const reports: DocumentPlacementReport[] = [];
  const missingTargets: string[] = [];

  for (const planned of targets) {
    const plannedSections = plannedSectionsOf(planned);
    const existing = [byId.get(planned.publishedId), byId.get(planned.draftId)].filter(
      (document): document is LivePlacementDocument => document !== undefined,
    );
    if (existing.length === 0) {
      missingTargets.push(planned.publishedId);
      continue;
    }

    for (const live of existing) {
      const ops = planIntakeFormInsertions(plannedSections, live.sections ?? []);
      const reportedOps: ReportedInsertOp[] = ops.map((op) => ({
        sectionKey: op.section._key,
        formKind: op.section.formKind,
        anchor: op.anchorKey,
        position: op.position,
      }));
      const baseReport = {
        id: live._id,
        isDraft: live._id.startsWith("drafts."),
        type: planned.type,
        slug: live.slug ?? slugOfPlannedDocument(planned),
        sourcePath: planned.sourcePath,
        rev: live._rev,
        ops: reportedOps,
      };

      if (ops.length === 0) {
        reports.push({ ...baseReport, action: "noop" });
        continue;
      }
      if (input.mode === "dry-run") {
        reports.push({ ...baseReport, action: "dry-run" });
        continue;
      }

      const mutations = mutationsForSectionInsertOps(live._id, live._rev, ops);
      try {
        await input.store.mutate(mutations);
        reports.push({ ...baseReport, action: "patched" });
      } catch (error) {
        if (!isImportRevisionConflict(error)) throw error;
        reports.push({
          ...baseReport,
          action: "conflict",
          error: "Document revision changed before patch.",
        });
      }
    }
  }

  return {
    mode: input.mode,
    counts: {
      plannedTargets: targets.length,
      existingDocuments: reports.length,
      drafts: reports.filter((document) => document.isDraft).length,
      documentsWithOps: reports.filter((document) => document.ops.length > 0).length,
      totalOps: reports.reduce((sum, document) => sum + document.ops.length, 0),
      patched: reports.filter((document) => document.action === "patched").length,
      noop: reports.filter((document) => document.action === "noop").length,
      conflicts: reports.filter((document) => document.action === "conflict").length,
      missingTargets: missingTargets.length,
    },
    missingTargets,
    documents: reports,
  };
}

function nearestExistingKey(
  sections: readonly PlannedSection[],
  start: number,
  step: -1 | 1,
  availableKeys: ReadonlySet<string>,
): string | null {
  for (let index = start; index >= 0 && index < sections.length; index += step) {
    const key = sections[index]?._key;
    if (key && availableKeys.has(key)) return key;
  }
  return null;
}

function slugOfPlannedDocument(planned: PlannedDocument): string | null {
  const slug = planned.document.slug;
  if (slug && typeof slug === "object" && "current" in slug && typeof slug.current === "string") {
    return slug.current;
  }
  return null;
}
