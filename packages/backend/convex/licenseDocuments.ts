import { AwsV4Signer } from "aws4fetch";
import { v } from "convex/values";

import { internal } from "./_generated/api";
import { internalQuery } from "./_generated/server";
import { shopperAction, shopperQuery, staffAction } from "./lib/access";
import { documentKey, documentWithKey, licensesOf, parseUpload, type DocumentOwner } from "./lib/licenses";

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

/**
 * A presigned URL for one object. Every header and query parameter given is
 * signed, so the request must send them unchanged.
 */
async function presign(
  target: Bucket,
  method: "PUT" | "GET",
  key: string,
  seconds: number,
  { headers = {}, query = {} }: { headers?: Record<string, string>; query?: Record<string, string> } = {},
) {
  const url = new URL(`${target.endpoint}/${target.bucket}/${key}`);
  url.searchParams.set("X-Amz-Expires", String(seconds));
  for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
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
    headers: { "content-type": upload.contentType, "content-length": String(upload.size) },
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

const viewArgs = { clientId: v.id("clients"), state: v.string(), key: v.string() };

export const documentOf = internalQuery({
  args: viewArgs,
  returns: v.union(v.object({ key: v.string(), name: v.string() }), v.null()),
  handler: async (ctx, { clientId, state, key }) => {
    const client = await ctx.db.get(clientId);
    const license = client ? licensesOf(client).find((row) => row.state === state) : undefined;
    const document = license ? documentWithKey(license, key) : null;
    return document ? { key: document.key, name: document.name } : null;
  },
});

/**
 * Opens the file in the browser under the name it was uploaded with, not its
 * key. `filename` is an ASCII fallback; `filename*` carries the exact name.
 */
function inlineDisposition(name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const exact = encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
  return `inline; filename="${ascii}"; filename*=UTF-8''${exact}`;
}

/**
 * A GET URL for the document staff saw, good for five minutes. `key` must
 * belong to the state's license, its renewal, or one of its records, so the
 * file opened is the one the card showed. Otherwise it reports `changed`.
 * Staff only.
 */
export const viewUrl = staffAction({
  args: viewArgs,
  returns: v.union(
    v.object({ kind: v.literal("ready"), url: v.string() }),
    v.object({ kind: v.literal("unavailable") }),
    v.object({ kind: v.literal("changed") }),
  ),
  handler: async (ctx, args): Promise<{ kind: "ready"; url: string } | { kind: "unavailable" } | { kind: "changed" }> => {
    const document: { key: string; name: string } | null = await ctx.runQuery(internal.licenseDocuments.documentOf, args);
    if (document === null) return { kind: "changed" };
    const target = bucket();
    if (!target) return { kind: "unavailable" };
    const query = { "response-content-disposition": inlineDisposition(document.name) };
    return { kind: "ready", url: await presign(target, "GET", document.key, VIEW_SECONDS, { query }) };
  },
});
