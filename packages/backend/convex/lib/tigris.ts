import { AwsV4Signer } from "aws4fetch";

export const TIGRIS_ENDPOINT = "https://t3.storage.dev";
export type Bucket = { accessKeyId: string; secretAccessKey: string; bucket: string; endpoint: string };

/**
 * A presigned URL for one object. Every header and query parameter given is
 * signed, so the request must send them unchanged.
 */
export async function presign(
  target: Bucket,
  method: "PUT" | "GET" | "HEAD",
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
