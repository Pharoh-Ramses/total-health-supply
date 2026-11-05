import { getCliClient } from "sanity/cli";

import { decideImportDelete, decideImportWrite, type StoredImportDocument } from "../lib/cms/import-decide";
import { planContentImport } from "../lib/cms/import-plan";
import { defaultHomepageContent } from "../lib/content/homepage-defaults";
import { defaultPracticeSolutions } from "../lib/content/practice-solution-defaults";

const mode = process.argv.includes("--unpublish") ? "unpublish" : "publish";
const expectedRevision = process.argv
  .find((argument) => argument.startsWith("--expected-revision="))
  ?.slice("--expected-revision=".length)
  .trim();
if (mode === "unpublish" && !expectedRevision) {
  console.error("Unpublish requires --expected-revision=<revision from the create receipt>.");
  process.exit(2);
}
const plan = planContentImport({
  homepage: defaultHomepageContent,
  practices: defaultPracticeSolutions,
  policies: [],
});
const synthetic = plan.documents.find((document) => document.type === "landingPage");
if (!synthetic) throw new Error("Synthetic landing page is missing from the plan.");

const client = getCliClient({ apiVersion: "2026-02-01", perspective: "raw", useCdn: false });
if (!client.config().token) {
  throw new Error("Run through sanity exec scripts/apply-synthetic.ts --with-user-token.");
}
const published = await client.fetch<StoredImportDocument | null>(
  "*[_id == $id][0]{_id,_rev,provenance}",
  { id: synthetic.publishedId },
);

if (mode === "unpublish") {
  const draft = await client.fetch<StoredImportDocument | null>(
    "*[_id == $id][0]{_id,_rev,provenance}",
    { id: synthetic.draftId },
  );
  const decision = decideImportDelete({
    publishedId: synthetic.publishedId,
    sourceHash: synthetic.sourceHash,
    expectedRevision,
    published,
    draft,
  });
  if (decision.action === "delete") {
    await client.mutate(decision.mutations);
    console.log(JSON.stringify({ action: "unpublished", id: decision.id }));
  } else {
    console.log(JSON.stringify(decision));
    if (decision.action === "conflict") process.exitCode = 2;
  }
} else if (!published) {
  try {
    const created: { _id: string; _type: string } = {
      _id: synthetic.publishedId,
      _type: synthetic.type,
      ...synthetic.document,
    };
    const result = await client.create(created);
    console.log(JSON.stringify({ action: "create", id: result._id, rev: result._rev }));
  } catch (error) {
    const message = error instanceof Error ? error.message : "create failed";
    console.log(JSON.stringify({ action: "forbidden", id: synthetic.publishedId, message }));
    process.exitCode = 2;
    process.exit();
  }
} else {
  const decision = decideImportWrite({
    publishedId: synthetic.publishedId,
    draftId: synthetic.draftId,
    publish: true,
    sourceHash: synthetic.sourceHash,
    published,
    draft: null,
  });
  console.log(JSON.stringify(decision));
  if (decision.action === "conflict") process.exitCode = 2;
}
