import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { ContentImportSource } from "../lib/cms/import-apply";
import { defaultHomepageContent } from "../lib/content/homepage-defaults";
import { defaultPracticeSolutions } from "../lib/content/practice-solution-defaults";

const defaultAppRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function buildImportSource(appRoot = defaultAppRoot): ContentImportSource {
  const legalDir = path.join(appRoot, "content", "legal");
  const policies = readdirSync(legalDir)
    .filter((name) => name.endsWith(".meta.json"))
    .sort()
    .map((name) => {
      const meta = JSON.parse(readFileSync(path.join(legalDir, name), "utf8")) as {
        title: string;
        slug: string;
      };
      return {
        slug: meta.slug,
        title: meta.title,
        html: readFileSync(path.join(legalDir, `${meta.slug}.html`), "utf8"),
      };
    });

  const imageDir = path.join(appRoot, "public", "images", "practices");
  const assets = readdirSync(imageDir)
    .filter((name) => name.endsWith(".jpg"))
    .sort()
    .map((name) => {
      const bytes = readFileSync(path.join(imageDir, name));
      return {
        path: `/images/practices/${name}`,
        sha1: createHash("sha1").update(bytes).digest("hex"),
      };
    });

  return {
    homepage: defaultHomepageContent,
    practices: defaultPracticeSolutions,
    policies,
    assets,
  };
}
