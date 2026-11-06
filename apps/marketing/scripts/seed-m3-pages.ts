import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { m3CreateMutations, m3SeedDocuments, type M3SeedDocument } from "../lib/cms/m3-pages";
import { dataset, projectId } from "../sanity/project";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(appRoot, "../..");
const apply = process.argv.includes("--apply");

if (projectId !== "ls1p5cep" || dataset !== "development") {
  throw new Error("M3 page seed is restricted to project ls1p5cep, dataset development.");
}

const documents = m3SeedDocuments();
if (!apply) {
  const mutations = guard(m3CreateMutations(documents, new Set()), documents);
  const report = {
    mode: "dry-run",
    projectId,
    dataset,
    applied: false,
    documentIds: documents.map((document) => ({
      draftId: document.draftId,
      publishedId: document.publishedId,
    })),
    mutations,
  };
  const evidenceDir = path.join(repoRoot, "docs", "marketing-evidence", "M3");
  mkdirSync(evidenceDir, { recursive: true });
  writeFileSync(path.join(evidenceDir, "seed-dryrun.json"), `${JSON.stringify(report, null, 2)}\n`);
  console.log(
    JSON.stringify({
      wrote: "docs/marketing-evidence/M3/seed-dryrun.json",
      mode: "dry-run",
      mutations: mutations.length,
    }),
  );
} else {
  const { getCliClient } = await import("sanity/cli");
  const client = getCliClient({ apiVersion: "2026-02-01", perspective: "raw", useCdn: false });
  const configured = client.config();
  if (configured.projectId !== projectId || configured.dataset !== dataset) {
    throw new Error("M3 page seed refused a Sanity client outside ls1p5cep/development.");
  }
  if (!configured.token) {
    throw new Error("No Sanity token is available. The seed stays a dry run.");
  }
  const ids = documents.flatMap((document) => [document.draftId, document.publishedId]);
  const existing = await client.fetch<string[]>("*[_id in $ids]._id", { ids });
  const mutations = guard(m3CreateMutations(documents, new Set(existing)), documents);
  if (mutations.length === 0) {
    console.log(JSON.stringify({ mode: "apply", projectId, dataset, created: [] }));
  } else {
    await client.mutate(
      mutations as unknown as Parameters<typeof client.mutate>[0],
      { visibility: "sync" },
    );
    console.log(
      JSON.stringify({
        mode: "apply",
        projectId,
        dataset,
        created: mutations.map((mutation) => mutation.createIfNotExists._id),
      }),
    );
  }
}

function guard(
  mutations: Array<{ createIfNotExists: Record<string, unknown> }>,
  planned: readonly M3SeedDocument[],
) {
  const allowed = new Set(planned.map((document) => document.draftId));
  return mutations.map((mutation) => {
    const keys = Object.keys(mutation);
    const id = mutation.createIfNotExists._id;
    if (keys.length !== 1 || keys[0] !== "createIfNotExists" || typeof id !== "string" || !allowed.has(id)) {
      throw new Error("M3 page seed refused a mutation outside the two new drafts.");
    }
    return mutation;
  });
}
