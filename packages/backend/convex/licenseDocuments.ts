import { AwsV4Signer } from "aws4fetch";
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalQuery } from "./_generated/server";
import { shopperAction, shopperQuery, staffAction } from "./lib/access";
import { documentKey, parseUpload, type DocumentOwner } from "./lib/licenses";

/** License documents live in a private Tigris bucket. The browser uploads and staff view through short-lived presigned URLs. */
type Bucket = { accessKeyId: string; secretAccessKey: string; bucket: string; endpoint: string };

const DEFAULT_ENDPOINT = "https://t3.storage.dev";
const UPLOAD_SECONDS = 10 * 60;
const VIEW_SECONDS = 5 * 60;

function bucket(): Bucket | null {
  const accessKeyId = process.env.TIGRIS_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.TIGRIS_SECRET_ACCESS_KEY?.trim();
  const name = process.env.TIGRIS_BUCKET?.trim();
  if (!accessKeyId || !secretAccessKey || !name) return null;
  const endpoint = (process.env.TIGRIS_ENDPOINT?.trim() || DEFAULT_ENDPOINT).replace(/\/+$/, "");
  return { accessKeyId, secretAccessKey, bucket: name, endpoint };
}

/** A presigned URL for one object. Every header given is signed, so the request must send it unchanged. */
async function presign(target: Bucket, method: "PUT" | "GET", key: string, seconds: number, headers: Record<string, string> = {}) {
  const url = new URL(`${target.endpoint}/${target.bucket}/${key}`);
  url.searchParams.set("X-Amz-Expires", String(seconds));
  const signed = await new AwsV4Signer({
    method,
    url: url.toString(),
    headers,
    accessKeyId: target.accessKeyId,
    secretAccessKey: target.secretAccessKey,
    service: "s3",
    region: "auto",
    signQuery: true,
    allHeaders: true,
  }).sign();
  return signed.url.toString();
}

const uploadArgs = { name: v.string(), contentType: v.string(), size: v.number() };
const uploadResultV = v.union(
  /** PUT the file to `url` with exactly this Content-Type, then record `key` with the license. */
  v.object({ kind: v.literal("ready"), url: v.string(), key: v.string() }),
  v.object({ kind: v.literal("unavailable") }),
);

async function signedUpload(owner: DocumentOwner, input: { name: string; contentType: string; size: number }) {
  const upload = parseUpload(input);
  const target = bucket();
  if (!target) return { kind: "unavailable" as const };
  const key = documentKey(owner, crypto.randomUUID());
  const url = await presign(target, "PUT", key, UPLOAD_SECONDS, {
    "content-type": upload.contentType,
    "content-length": String(upload.size),
  });
  return { kind: "ready" as const, url, key };
}

/** Whether license documents can be uploaded at all, so a form can say so before anyone picks a file. */
export const available = shopperQuery({
  args: {},
  returns: v.boolean(),
  handler: async () => bucket() !== null,
});

/** A shopper's upload URL, under their own Clerk user id. */
export const uploadUrl = shopperAction({
  args: uploadArgs,
  returns: uploadResultV,
  handler: async (ctx, args) => await signedUpload({ kind: "shopper", clerkUserId: ctx.shopper.clerkUserId }, args),
});

/** A staff upload URL, under the `staff` prefix. */
export const staffUploadUrl = staffAction({
  args: uploadArgs,
  returns: uploadResultV,
  handler: async (_ctx, args) => await signedUpload({ kind: "staff" }, args),
});

export const documentKeyOf = internalQuery({
  args: { clientId: v.id("clients"), state: v.string() },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, { clientId, state }) => {
    const client = await ctx.db.get(clientId);
    return client?.licenses?.find((license) => license.state === state)?.document?.key ?? null;
  },
});

/** A GET URL for the document on one state's license, good for five minutes. Staff only. */
export const viewUrl = staffAction({
  args: { clientId: v.id("clients"), state: v.string() },
  returns: v.union(
    v.object({ kind: v.literal("ready"), url: v.string() }),
    v.object({ kind: v.literal("unavailable") }),
    v.object({ kind: v.literal("missing") }),
  ),
  handler: async (ctx, args): Promise<{ kind: "ready"; url: string } | { kind: "unavailable" } | { kind: "missing" }> => {
    const key: string | null = await ctx.runQuery(internal.licenseDocuments.documentKeyOf, args);
    if (key === null) return { kind: "missing" };
    const target = bucket();
    if (!target) return { kind: "unavailable" };
    return { kind: "ready", url: await presign(target, "GET", key, VIEW_SECONDS) };
  },
});
