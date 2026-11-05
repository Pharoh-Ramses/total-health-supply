import { getCliClient } from "sanity/cli";

import { decideImportWrite } from "../lib/cms/import-decide";
import { planContentImport } from "../lib/cms/import-plan";
import { defaultHomepageContent } from "../lib/content/homepage-defaults";
import { defaultPracticeSolutions } from "../lib/content/practice-solution-defaults";

const mode = process.argv.includes("--unpublish") ? "unpublish" : "publish";
const plan = planContentImport({
  homepage: defaultHomepageContent,
  practices: defaultPracticeSolutions,
  policies: [],
});
const synthetic = plan.documents.find((document) => document.type === "landingPage");
if (!synthetic) throw new Error("Synthetic landing page is missing from the plan.");

const client = getCliClient({ apiVersion: "2026-02-01" });
const published = await client.fetch<{
  _id: string;
  _rev: string;
  provenance?: { sourceHash?: string | null } | null;
} | null>("*[_id == $id][0]{_id,_rev,provenance}", { id: synthetic.publishedId });

if (mode === "unpublish") {
  if (!published) {
    console.log(JSON.stringify({ action: "already-unpublished", id: synthetic.publishedId }));
  } else if (published.provenance?.sourceHash !== synthetic.sourceHash) {
    console.log(JSON.stringify({ action: "conflict", id: published._id, rev: published._rev }));
    process.exitCode = 2;
  } else {
    await client.delete(synthetic.publishedId);
    console.log(JSON.stringify({ action: "unpublished", id: synthetic.publishedId }));
  }
} else if (!published) {
  try {
    const created: { _id: string; _type: string } = {
      _id: synthetic.publishedId,
      _type: synthetic.type,
      ...synthetic.document,
    };
    await client.create(created);
  } catch (error) {
    const message = error instanceof Error ? error.message : "create failed";
    console.log(JSON.stringify({ action: "forbidden", id: synthetic.publishedId, message }));
    process.exitCode = 2;
    process.exit();
  }
  console.log(JSON.stringify({ action: "create", id: synthetic.publishedId }));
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
