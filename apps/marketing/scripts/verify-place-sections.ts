import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { ClientError } from "@sanity/client";
import type { Mutation } from "next-sanity";

import { planContentImport } from "../lib/cms/import-plan";
import {
  applySectionInsertOps,
  mutationsForSectionInsertOps,
  placeIntakeForms,
  planIntakeFormInsertions,
  plannedDocumentsWithIntakeForms,
  plannedSectionsOf,
  sanityPlacementStore,
  type LivePlacementDocument,
  type LiveSection,
  type PlacementStore,
  type PlannedIntakeFormSection,
  type PlannedSection,
} from "../lib/cms/place-sections";
import { buildImportSource } from "./import-source";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function section(key: string, type = "benefits"): PlannedSection {
  return { _key: key, _type: type };
}

function intake(key: string, formKind = "quote", heading = "Form"): PlannedIntakeFormSection {
  return { _key: key, _type: "intakeForm", formKind, heading };
}

for (const file of [
  path.join(appRoot, "lib/cms/place-sections.ts"),
  path.join(appRoot, "scripts/place-intake-forms.ts"),
]) {
  const text = readFileSync(file, "utf8");
  assert.equal(text.includes("createOrReplace"), false, file);
  assert.equal(text.includes("createIfNotExists"), false, file);
  assert.equal(text.includes(".create("), false, file);
}

{
  const planned = [section("hero", "hero"), section("stats"), intake("form-1", "individual"), section("faq", "faq")];
  const live: LiveSection[] = [
    section("hero", "hero"),
    { _key: "form-1", _type: "intakeForm" },
    section("stats"),
    section("faq", "faq"),
  ];
  assert.deepEqual(planIntakeFormInsertions(planned, live), []);
}

{
  const form = intake("form-1", "individual");
  const planned = [section("hero", "hero"), section("stats"), form, section("testimonials", "testimonials")];
  const live = [section("hero", "hero"), section("stats"), section("testimonials", "testimonials")];
  const ops = planIntakeFormInsertions(planned, live);
  assert.deepEqual(ops, [{ position: "after", anchorKey: "stats", section: form }]);
  const applied = applySectionInsertOps(live, ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["hero", "stats", "form-1", "testimonials"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form = intake("form-1", "quote");
  const planned = [
    section("hero", "hero"),
    section("col-1", "productCollection"),
    section("col-2", "productCollection"),
    form,
    section("faq", "faq"),
  ];
  const live = [section("hero", "hero"), section("col-1", "productCollection"), section("faq", "faq")];
  const ops = planIntakeFormInsertions(planned, live);
  assert.deepEqual(ops, [{ position: "after", anchorKey: "col-1", section: form }]);
  const applied = applySectionInsertOps(live, ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["hero", "col-1", "form-1", "faq"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form = intake("form-1", "quote");
  const planned = [
    section("hero", "hero"),
    section("col-1", "productCollection"),
    form,
    section("faq", "faq"),
    section("quotes", "testimonials"),
  ];
  const live = [section("custom-hero", "hero"), section("quotes", "testimonials")];
  const ops = planIntakeFormInsertions(planned, live);
  assert.deepEqual(ops, [{ position: "before", anchorKey: "quotes", section: form }]);
  const applied = applySectionInsertOps(live, ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["custom-hero", "form-1", "quotes"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form = intake("form-1", "credit_application");
  const planned = [section("hero", "hero"), section("body", "richText"), form];
  const live = [section("editor-1", "hero"), section("editor-2", "richText")];
  const ops = planIntakeFormInsertions(planned, live);
  assert.deepEqual(ops, [{ position: "append", anchorKey: null, section: form }]);
  const applied = applySectionInsertOps(live, ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["editor-1", "editor-2", "form-1"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form = intake("form-1", "credit_application");
  const planned = [section("hero", "hero"), form];
  const ops = planIntakeFormInsertions(planned, []);
  assert.deepEqual(ops, [{ position: "append", anchorKey: null, section: form }]);
  const applied = applySectionInsertOps([], ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["form-1"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form1 = intake("form-1", "quote");
  const form2 = intake("form-2", "individual");
  const planned = [section("a"), form1, section("b"), form2, section("c")];
  const live = [section("a"), section("b"), section("c")];
  const ops = planIntakeFormInsertions(planned, live);
  assert.deepEqual(ops, [
    { position: "after", anchorKey: "a", section: form1 },
    { position: "after", anchorKey: "b", section: form2 },
  ]);
  const applied = applySectionInsertOps(live, ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["a", "form-1", "b", "form-2", "c"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form1 = intake("form-1", "quote");
  const form2 = intake("form-2", "individual");
  const planned = [section("a"), form1, form2, section("b")];
  const live = [section("a"), section("b")];
  const ops = planIntakeFormInsertions(planned, live);
  assert.deepEqual(ops, [
    { position: "after", anchorKey: "a", section: form1 },
    { position: "after", anchorKey: "form-1", section: form2 },
  ]);
  const applied = applySectionInsertOps(live, ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["a", "form-1", "form-2", "b"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form1 = intake("form-1", "quote");
  const form2 = intake("form-2", "individual");
  const planned = [section("missing-a"), form1, form2, section("b")];
  const live = [section("b")];
  const ops = planIntakeFormInsertions(planned, live);
  assert.deepEqual(ops, [
    { position: "before", anchorKey: "b", section: form1 },
    { position: "after", anchorKey: "form-1", section: form2 },
  ]);
  const applied = applySectionInsertOps(live, ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["form-1", "form-2", "b"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form1 = intake("form-1", "quote");
  const form2 = intake("form-2", "individual");
  const planned = [section("missing-a"), form1, section("missing-b"), form2];
  const live = [section("custom")];
  const ops = planIntakeFormInsertions(planned, live);
  assert.deepEqual(ops, [
    { position: "append", anchorKey: null, section: form1 },
    { position: "after", anchorKey: "form-1", section: form2 },
  ]);
  const applied = applySectionInsertOps(live, ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["custom", "form-1", "form-2"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form1 = intake("form-1", "quote");
  const form2 = intake("form-2", "individual");
  const planned = [section("a"), section("non-form-missing"), form1, form2, section("b")];
  const live = [section("a"), form1, section("b")];
  const ops = planIntakeFormInsertions(planned, live);
  assert.deepEqual(ops, [{ position: "after", anchorKey: "form-1", section: form2 }]);
  const applied = applySectionInsertOps(live, ops);
  assert.deepEqual(
    applied.map((entry) => entry._key),
    ["a", "form-1", "form-2", "b"],
  );
  assert.deepEqual(planIntakeFormInsertions(planned, applied), []);
}

{
  const form1 = intake("form-1", "quote");
  const form2 = intake("form-2", "credit_application");
  assert.deepEqual(mutationsForSectionInsertOps("doc-1", "rev-1", []), []);
  assert.throws(
    () => mutationsForSectionInsertOps("doc-1", "", [{ position: "append", anchorKey: null, section: form1 }]),
    /revision/i,
  );
  const mutations = mutationsForSectionInsertOps("doc-1", "rev-1", [
    { position: "after", anchorKey: "anchor-a", section: form1 },
    { position: "before", anchorKey: "anchor-b", section: form2 },
  ]);
  assert.deepEqual(mutations, [
    {
      patch: {
        id: "doc-1",
        ifRevisionID: "rev-1",
        insert: { after: 'sections[_key=="anchor-a"]', items: [form1] },
      },
    },
    {
      patch: {
        id: "doc-1",
        insert: { before: 'sections[_key=="anchor-b"]', items: [form2] },
      },
    },
  ]);

  const appendMutations = mutationsForSectionInsertOps("doc-2", "rev-2", [
    { position: "append", anchorKey: null, section: form2 },
  ]);
  assert.deepEqual(appendMutations, [
    {
      patch: {
        id: "doc-2",
        ifRevisionID: "rev-2",
        setIfMissing: { sections: [] },
        insert: { after: "sections[-1]", items: [form2] },
      },
    },
  ]);
}

const fullPlan = planContentImport(buildImportSource(appRoot));
const formTargets = plannedDocumentsWithIntakeForms(fullPlan.documents);
assert.equal(formTargets.length, 11);
assert.equal(formTargets.filter((doc) => doc.type === "homePage").length, 1);
assert.equal(formTargets.filter((doc) => doc.type === "practicePage").length, 9);
assert.equal(formTargets.filter((doc) => doc.type === "policyPage").length, 1);
assert.equal(
  formTargets.find((doc) => doc.type === "policyPage")?.sourcePath,
  "/credit-program-terms-and-conditions",
);

class MemoryPlacementStore implements PlacementStore {
  readonly docs = new Map<string, LivePlacementDocument>();
  readonly fetchedIdSets: string[][] = [];
  readonly mutationLog: Mutation[][] = [];
  conflictIds = new Set<string>();
  failId: string | null = null;

  seed(doc: LivePlacementDocument) {
    this.docs.set(doc._id, {
      ...doc,
      sections: doc.sections ? [...doc.sections] : doc.sections,
    });
  }

  async fetchByIds(ids: string[]): Promise<LivePlacementDocument[]> {
    this.fetchedIdSets.push([...ids]);
    return ids.flatMap((id) => {
      const doc = this.docs.get(id);
      return doc ? [{ ...doc, sections: doc.sections ? [...doc.sections] : doc.sections }] : [];
    });
  }

  async mutate(mutations: Mutation[]): Promise<void> {
    this.mutationLog.push(mutations);
    for (const mutation of mutations) {
      const keys = Object.keys(mutation);
      assert.deepEqual(keys, ["patch"], "Only patch mutations are allowed.");
      assert.ok("patch" in mutation);
      const patch = mutation.patch;
      assert.equal(patch.set, undefined);
      assert.equal(patch.unset, undefined);
      assert.ok("id" in patch && typeof patch.id === "string");
      const id = patch.id;
      if (this.failId === id) throw new Error("unexpected network error");
      const current = this.docs.get(id);
      assert.ok(current, `Must not patch missing document ${id}`);
      if (
        this.conflictIds.has(id) ||
        (typeof patch.ifRevisionID === "string" && patch.ifRevisionID !== current._rev)
      ) {
        throw revisionConflictError(id);
      }
      const nextSections: LiveSection[] = Array.isArray(current.sections)
        ? [...current.sections]
        : patch.setIfMissing
          ? []
          : (() => {
              throw new Error("sections missing without setIfMissing");
            })();
      const insert = patch.insert;
      assert.ok(insert, "Patch must include an insert operation.");
      assert.equal("replace" in insert, false);
      const items = insert.items as PlannedIntakeFormSection[];
      if ("after" in insert) {
        if (insert.after === "sections[-1]") {
          nextSections.push(...items);
        } else {
          const anchorKey = parseKeySelector(insert.after);
          const idx = nextSections.findIndex((entry) => entry._key === anchorKey);
          assert.ok(idx >= 0, `Anchor ${anchorKey} missing`);
          nextSections.splice(idx + 1, 0, ...items);
        }
      } else if ("before" in insert) {
        const anchorKey = parseKeySelector(insert.before);
        const idx = nextSections.findIndex((entry) => entry._key === anchorKey);
        assert.ok(idx >= 0, `Anchor ${anchorKey} missing`);
        nextSections.splice(idx, 0, ...items);
      } else {
        assert.fail("Insert patch must use after or before.");
      }
      this.docs.set(id, {
        ...current,
        _rev: `${current._rev}-next`,
        sections: nextSections,
      });
    }
  }
}

function parseKeySelector(selector: string): string {
  const match = /^sections\[_key==(".*")\]$/.exec(selector);
  assert.ok(match, `Unexpected selector: ${selector}`);
  return JSON.parse(match[1]!) as string;
}

function revisionConflictError(id: string): ClientError {
  return new ClientError({
    statusCode: 409,
    headers: {},
    method: "POST",
    url: "https://ls1p5cep.api.sanity.io/v2026-02-01/data/mutate/development",
    body: {
      error: {
        type: "mutationError",
        description: "Mutation failed",
        items: [
          {
            error: {
              type: "documentRevisionIDDoesNotMatchError",
              description: `Document "${id}" has an unexpected revision ID`,
            },
          },
        ],
      },
    },
  });
}

async function verifyPlacementFlow() {
  const store = new MemoryPlacementStore();
  const home = formTargets.find((doc) => doc.type === "homePage")!;
  const urgent = formTargets.find((doc) => doc.sourcePath === "/urgent-care-solutions")!;
  const credit = formTargets.find((doc) => doc.sourcePath === "/credit-program-terms-and-conditions")!;

  for (const target of formTargets) {
    if (target.sourcePath === "/concierge-medical-solutions") continue;
    const withoutForm = plannedSectionsOf(target)
      .filter((entry) => entry._type !== "intakeForm")
      .map((entry) => ({ _key: entry._key, _type: entry._type }));
    const slugObj = target.document.slug as { current?: string } | undefined;
    store.seed({
      _id: target.publishedId,
      _rev: `rev-${target.publishedId}`,
      _type: target.type,
      slug: slugObj?.current ?? null,
      sections: withoutForm,
    });
  }
  store.seed({
    _id: urgent.draftId,
    _rev: "rev-urgent-draft",
    _type: "practicePage",
    slug: "urgent-care-solutions",
    sections: [
      { _key: "editor-custom-hero", _type: "hero" },
      ...plannedSectionsOf(urgent)
        .filter((entry) => entry._type === "faq")
        .map((entry) => ({ _key: entry._key, _type: entry._type })),
    ],
  });

  const dryRun = await placeIntakeForms({
    documents: fullPlan.documents,
    store,
    mode: "dry-run",
  });
  assert.equal(store.mutationLog.length, 0);
  assert.equal(store.fetchedIdSets[0]?.length, 22);
  assert.equal(dryRun.counts.plannedTargets, 11);
  assert.equal(dryRun.counts.existingDocuments, 11);
  assert.equal(dryRun.counts.drafts, 1);
  assert.equal(dryRun.counts.documentsWithOps, 11);
  assert.equal(dryRun.counts.totalOps, 11);
  assert.equal(dryRun.counts.missingTargets, 1);
  assert.equal(
    dryRun.documents.find((doc) => doc.id === home.publishedId)?.ops[0]?.formKind,
    "individual",
  );
  assert.equal(
    dryRun.documents.find((doc) => doc.id === urgent.draftId)?.ops[0]?.position,
    "before",
  );
  assert.equal(
    dryRun.documents.find((doc) => doc.id === credit.publishedId)?.ops[0]?.formKind,
    "credit_application",
  );

  store.conflictIds.add(urgent.draftId);
  const firstApply = await placeIntakeForms({
    documents: fullPlan.documents,
    store,
    mode: "apply",
  });
  assert.equal(firstApply.counts.patched, 10);
  assert.equal(firstApply.counts.conflicts, 1);
  assert.equal(firstApply.counts.noop, 0);
  assert.equal(
    firstApply.documents.find((doc) => doc.id === urgent.draftId)?.action,
    "conflict",
  );
  assert.equal(store.docs.has(formTargets.find((d) => d.sourcePath === "/concierge-medical-solutions")!.publishedId), false);
  assert.equal(
    store.docs.get(urgent.draftId)?.sections?.some((entry) => entry._type === "intakeForm"),
    false,
  );
  assert.equal(
    store.docs.get(home.publishedId)?.sections?.some((entry) => entry._type === "intakeForm"),
    true,
  );

  store.conflictIds.clear();
  const secondApply = await placeIntakeForms({
    documents: fullPlan.documents,
    store,
    mode: "apply",
  });
  assert.equal(secondApply.counts.patched, 1);
  assert.equal(secondApply.counts.noop, 10);
  assert.equal(secondApply.counts.conflicts, 0);

  const mutationsBeforeThird = store.mutationLog.length;
  const thirdApply = await placeIntakeForms({
    documents: fullPlan.documents,
    store,
    mode: "apply",
  });
  assert.equal(thirdApply.counts.patched, 0);
  assert.equal(thirdApply.counts.noop, 11);
  assert.equal(thirdApply.counts.totalOps, 0);
  assert.equal(store.mutationLog.length, mutationsBeforeThird);

  const nullSectionsStore = new MemoryPlacementStore();
  nullSectionsStore.seed({
    _id: credit.publishedId,
    _rev: "rev-null",
    _type: "policyPage",
    slug: "credit-program-terms-and-conditions",
    sections: null,
  });
  const nullRun = await placeIntakeForms({
    documents: [credit],
    store: nullSectionsStore,
    mode: "apply",
  });
  assert.equal(nullRun.counts.patched, 1);
  assert.equal(nullRun.documents[0]?.ops[0]?.position, "append");
  assert.equal(nullSectionsStore.docs.get(credit.publishedId)?.sections?.length, 1);

  const errorStore = new MemoryPlacementStore();
  errorStore.seed({
    _id: home.publishedId,
    _rev: "rev-err",
    _type: "homePage",
    slug: null,
    sections: [],
  });
  errorStore.failId = home.publishedId;
  await assert.rejects(
    () => placeIntakeForms({ documents: [home], store: errorStore, mode: "apply" }),
    /unexpected network error/,
  );

  const adapterCalls: string[] = [];
  const adapter = sanityPlacementStore({
    async fetch(query, params) {
      adapterCalls.push(`${query} ${JSON.stringify(params)}`);
      return [{ _id: "homePage", _rev: "r1", _type: "homePage", slug: null, sections: [] }];
    },
    async mutate(mutations, options) {
      adapterCalls.push(`${JSON.stringify(mutations)} ${JSON.stringify(options)}`);
    },
  });
  assert.deepEqual(await adapter.fetchByIds([]), []);
  assert.equal((await adapter.fetchByIds(["homePage"])).length, 1);
  await adapter.mutate([]);
  await adapter.mutate([{ patch: { id: "homePage", ifRevisionID: "r1", setIfMissing: { sections: [] } } }]);
  assert.equal(adapterCalls.length, 2);
  assert.equal(adapterCalls[0]?.includes("_id in $ids"), true);
  assert.equal(adapterCalls[1]?.includes('"visibility":"sync"'), true);

  console.log("place sections checks ok");
}

await verifyPlacementFlow();
