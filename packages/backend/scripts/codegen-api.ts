/**
 * Rewrites convex/_generated/api.d.ts from the module list, in the shape
 * `convex codegen` writes, without contacting a deployment. Run after adding or
 * removing a Convex module. `--check` exits nonzero when the file is stale.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const root = process.env.CODEGEN_ROOT ?? path.join(import.meta.dirname, "..", "convex");
const target = path.join(root, "_generated", "api.d.ts");

function modules(dir: string, prefix = ""): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(dir).sort()) {
    if (entry === "_generated" || entry === "node_modules") continue;
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) found.push(...modules(full, `${prefix}${entry}/`));
    else if (/^[^.]+\.ts$/.test(entry) && !(prefix === "" && entry === "schema.ts")) found.push(`${prefix}${entry.slice(0, -3)}`);
  }
  return found;
}

const names = modules(root).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const alias = (name: string) => name.replace(/\//g, "_");
const key = (name: string) => (name.includes("/") ? `"${name}"` : name);

const text = `/* eslint-disable */
/**
 * Generated \`api\` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run \`npx convex dev\`.
 * @module
 */

${names.map((name) => `import type * as ${alias(name)} from "../${name}.js";`).join("\n")}

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
${names.map((name) => `  ${key(name)}: typeof ${alias(name)};`).join("\n")}
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * \`\`\`js
 * const myFunctionReference = api.myModule.myFunction;
 * \`\`\`
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * \`\`\`js
 * const myFunctionReference = internal.myModule.myFunction;
 * \`\`\`
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {};
`;

if (process.argv.includes("--check")) {
  if (readFileSync(target, "utf8") !== text) {
    console.error("convex/_generated/api.d.ts is stale. Run: bun scripts/codegen-api.ts");
    process.exit(1);
  }
} else {
  writeFileSync(target, text);
}
