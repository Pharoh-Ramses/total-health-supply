import path from "node:path";
import { fileURLToPath } from "node:url";

import { getCliClient } from "sanity/cli";

import { importClientOptions, importMode } from "../lib/cms/import-apply";
import { planContentImport } from "../lib/cms/import-plan";
import { placeIntakeForms, sanityPlacementStore } from "../lib/cms/place-sections";
import { buildImportSource } from "./import-source";

const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = importMode(process.argv);

const client = getCliClient(importClientOptions);
const configured = client.config();
if (configured.projectId !== "ls1p5cep" || configured.dataset !== "development") {
  throw new Error("Form placement is restricted to Total Health Supply's development dataset.");
}
if (!configured.token) {
  throw new Error(
    mode === "apply"
      ? "Run through sanity exec scripts/place-intake-forms.ts --with-user-token -- --apply."
      : "Run through sanity exec scripts/place-intake-forms.ts --with-user-token.",
  );
}

const plan = planContentImport(buildImportSource(appRoot));
const execution = await placeIntakeForms({
  documents: plan.documents,
  store: sanityPlacementStore(client),
  mode,
});

console.log(
  JSON.stringify(
    {
      projectId: configured.projectId,
      dataset: configured.dataset,
      ...execution,
    },
    null,
    2,
  ),
);

if (execution.counts.conflicts > 0) {
  process.exitCode = 2;
}
