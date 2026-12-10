/**
 * Sets CORS on the license-document bucket so the shop and the WMS can PUT
 * presigned uploads from the browser. The Tigris keys are read from the Convex
 * environment with `convex env get` and never printed.
 *
 *   bun scripts/tigris-cors.ts [--prod] [--origin https://example.com ...] [--dry-run]
 *
 * Dev allows the local shop and WMS (ports 3000 and 3001). Both add SHOP_URL
 * (default the live shop) and WMS_URL from the Convex environment, then every
 * --origin given.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

import { AwsClient } from "aws4fetch";

import { DEFAULT_SHOP_URL } from "../convex/lib/memberMail";

const args = process.argv.slice(2);
const prod = args.includes("--prod");
const dryRun = args.includes("--dry-run");

function convexEnv(name: string): string | undefined {
  try {
    const value = execFileSync("bunx", ["convex", "env", "get", name, ...(prod ? ["--prod"] : [])], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
    return value.trim() || undefined;
  } catch {
    return undefined;
  }
}

function origin(raw: string): string {
  const url = new URL(raw);
  return url.origin;
}

const origins = [
  ...new Set(
    [
      ...(prod ? [] : ["http://localhost:3000", "http://localhost:3001"]),
      convexEnv("SHOP_URL") ?? DEFAULT_SHOP_URL,
      convexEnv("WMS_URL"),
      ...args.flatMap((arg, index) => (arg === "--origin" && args[index + 1] ? [args[index + 1]] : [])),
    ]
      .filter((value): value is string => Boolean(value))
      .map(origin),
  ),
];

const xml = [
  "<CORSConfiguration>",
  "<CORSRule>",
  ...origins.map((allowed) => `<AllowedOrigin>${allowed}</AllowedOrigin>`),
  "<AllowedMethod>PUT</AllowedMethod>",
  "<AllowedHeader>content-type</AllowedHeader>",
  "<ExposeHeader>ETag</ExposeHeader>",
  "<MaxAgeSeconds>3600</MaxAgeSeconds>",
  "</CORSRule>",
  "</CORSConfiguration>",
].join("");

console.log(`Origins allowed to upload: ${origins.join(", ")}`);
if (dryRun) {
  console.log(xml);
  process.exit(0);
}

const accessKeyId = convexEnv("TIGRIS_ACCESS_KEY_ID");
const secretAccessKey = convexEnv("TIGRIS_SECRET_ACCESS_KEY");
const bucket = convexEnv("TIGRIS_BUCKET");
const endpoint = (convexEnv("TIGRIS_ENDPOINT") ?? "https://t3.storage.dev").replace(/\/+$/, "");
if (!accessKeyId || !secretAccessKey || !bucket) {
  console.error("Set TIGRIS_ACCESS_KEY_ID, TIGRIS_SECRET_ACCESS_KEY, and TIGRIS_BUCKET in the Convex environment first.");
  process.exit(1);
}

const client = new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: "auto" });
const response = await client.fetch(`${endpoint}/${bucket}?cors`, {
  method: "PUT",
  body: xml,
  headers: {
    "content-type": "application/xml",
    "content-md5": createHash("md5").update(xml).digest("base64"),
  },
});
if (!response.ok) {
  console.error(`Tigris refused the CORS rule: HTTP ${response.status} ${await response.text()}`);
  process.exit(1);
}
console.log(`CORS set on bucket ${bucket}.`);
