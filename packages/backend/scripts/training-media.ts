import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { AwsClient } from "aws4fetch";

import { courses } from "../../../apps/wms/app/training/lessons";
import { presign, TIGRIS_ENDPOINT } from "../convex/lib/tigris";

const [command, courseId, target, ...extra] = process.argv.slice(2);
const course = courses.find(({ id }) => id === courseId);
if (
  !course ||
  extra.length ||
  !["publish", "pull", "verify"].includes(command) ||
  (target && (target !== "--prod" || command !== "verify"))
) {
  throw new Error(
    "Usage: bun packages/backend/scripts/training-media.ts <publish|pull|verify> <course-id> [--prod for verify]",
  );
}

const backend = path.resolve(import.meta.dirname, "..");
const manifest = path.join(backend, "training-videos.json");
const videos: Record<string, string> = JSON.parse(readFileSync(manifest, "utf8"));
const directory = path.resolve(backend, "../../docs", course.id + "-training");

function credential(name: "ACCESS_KEY_ID" | "SECRET_ACCESS_KEY" | "BUCKET") {
  const variable = "TIGRIS_TRAINING_" + name;
  if (command === "publish") {
    const value = process.env[variable]?.trim();
    if (!value) throw new Error("Set " + variable + " to publish.");
    return value;
  }
  return execFileSync("bunx", ["convex", "env", "get", variable, ...(target ? [target] : [])], {
    cwd: backend,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "ignore"],
  }).trim();
}

const bucket = credential("BUCKET");
if (!/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(bucket)) throw new Error("Invalid training bucket");
const credentials = {
  accessKeyId: credential("ACCESS_KEY_ID"),
  secretAccessKey: credential("SECRET_ACCESS_KEY"),
};
const storage = { ...credentials, bucket, endpoint: TIGRIS_ENDPOINT };
const client = new AwsClient({ ...credentials, region: "auto", service: "s3" });
const base = `${TIGRIS_ENDPOINT}/${bucket}`;
const cacheControl = "private, no-store";

if (command === "publish") {
  const status = await client.fetch(base + "?policyStatus", { redirect: "error" });
  if (!status.ok || !(await status.text()).includes("<IsPublic>false</IsPublic>")) {
    throw new Error("Could not confirm the training bucket is private. No videos uploaded.");
  }
}

function sha256(body: Uint8Array) {
  return createHash("sha256").update(body).digest("hex");
}

for (const { id } of course.lessons) {
  const file = path.join(directory, id + ".mp4");
  const local = command !== "verify" && existsSync(file) ? readFileSync(file) : null;
  if (command === "publish" && (!local || local.toString("ascii", 4, 8) !== "ftyp")) {
    throw new Error("Missing or invalid MP4: " + file);
  }
  const digest = command === "publish" && local ? sha256(local) : videos[id];
  if (!/^[a-f0-9]{64}$/.test(digest)) throw new Error("Unknown video: " + id);
  if (command === "pull" && local && sha256(local) !== digest) {
    throw new Error("Move the modified video before pulling: " + file);
  }
  const key = `${id}/${digest}.mp4`;
  const url = `${base}/${key}`;
  let response = await client.fetch(url, { redirect: "error" });
  if (command === "publish" && local && response.status === 404) {
    const upload = await client.fetch(url, {
      method: "PUT",
      redirect: "error",
      headers: {
        "content-type": "video/mp4",
        "cache-control": cacheControl,
        "if-none-match": "*",
      },
      body: local,
    });
    if (!upload.ok && upload.status !== 412)
      throw new Error(`Upload failed for ${id}: HTTP ${upload.status}`);
    response = await client.fetch(url, { redirect: "error" });
  }
  if (!response.ok) throw new Error(`Download failed for ${id}: HTTP ${response.status}`);
  const data = new Uint8Array(await response.arrayBuffer());
  if (
    sha256(data) !== digest ||
    response.headers.get("content-type") !== "video/mp4" ||
    response.headers.get("cache-control") !== cacheControl
  ) {
    throw new Error("Invalid remote video: " + id);
  }
  if (command !== "pull") {
    const headers = { Range: "bytes=0-7" };
    const anonymous = await fetch(url, { headers, redirect: "error" });
    if (![401, 403, 404].includes(anonymous.status)) throw new Error("Expected private video: " + id);
    const head = await fetch(await presign(storage, "HEAD", key, 60), { method: "HEAD", redirect: "error" });
    if (head.status !== 200 || Number(head.headers.get("content-length")) !== data.length) {
      throw new Error("Signed video metadata failed: " + id);
    }
    const partial = await fetch(await presign(storage, "GET", key, 60), { headers, redirect: "error" });
    if (partial.status !== 206 || !Buffer.from(await partial.arrayBuffer()).equals(data.subarray(0, 8))) {
      throw new Error("Signed video seek failed: " + id);
    }
    console.log(id, "unsigned", anonymous.status, "HEAD", head.status, "signed range", partial.status, cacheControl);
  }
  if (command === "pull" && !local) writeFileSync(file, data, { flag: "wx" });
  videos[id] = digest;
  console.log("Verified", id, data.length, "bytes");
}

if (command === "publish") {
  const sorted = Object.fromEntries(
    Object.keys(videos)
      .sort()
      .map((id) => [id, videos[id]]),
  );
  const temp = manifest + "." + process.pid + ".tmp";
  writeFileSync(temp, JSON.stringify(sorted, null, 2) + "\n", { flag: "wx" });
  renameSync(temp, manifest);
}
