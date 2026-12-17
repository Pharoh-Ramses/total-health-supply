import { AwsV4Signer } from "aws4fetch";
import { convexTest } from "convex-test";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import videos from "../training-videos.json";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const args = { lessonId: "01-find-stock", method: "GET" } as const;

beforeEach(() => {
  vi.stubEnv("TIGRIS_TRAINING_BUCKET", "ths-training");
  vi.stubEnv("TIGRIS_TRAINING_ACCESS_KEY_ID", "training-id");
  vi.stubEnv("TIGRIS_TRAINING_SECRET_ACCESS_KEY", "training-secret");
  vi.stubEnv("TIGRIS_BUCKET", "ths-licenses");
  vi.stubEnv("TIGRIS_ACCESS_KEY_ID", "licenses-id");
  vi.stubEnv("TIGRIS_SECRET_ACCESS_KEY", "licenses-secret");
  vi.stubEnv("TIGRIS_ENDPOINT", "https://licenses.example");
});

afterEach(() => vi.unstubAllEnvs());

test("only staff can request playback", async () => {
  const t = convexTest(schema, modules);
  await expect(t.action(api.training.playbackUrl, args)).rejects.toThrow(/unauthenticated/);
  const other = t.withIdentity({ subject: "user", org_slug: "other" });
  await expect(other.action(api.training.playbackUrl, args)).rejects.toThrow(/forbidden/);
  vi.stubEnv("WMS_ADMIN_ORG_SLUG", "");
  await expect(t.withIdentity(STAFF).action(api.training.playbackUrl, args)).rejects.toThrow(/forbidden/);
});

test.each(["GET", "HEAD"] as const)("signs %s for each exact video for 15 minutes, allowing range requests", async (method) => {
  const staff = convexTest(schema, modules).withIdentity(STAFF);
  for (const [lessonId, digest] of Object.entries(videos)) {
    const signed = await staff.action(api.training.playbackUrl, { lessonId, method });
    if (!signed) throw new Error(`No playback URL for ${lessonId}`);
    const url = new URL(signed);
    const object = `https://t3.storage.dev/ths-training/${lessonId}/${digest}.mp4`;
    expect(url.origin + url.pathname).toBe(object);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("host");
    expect(url.searchParams.get("X-Amz-Credential")).toMatch(/^training-id\/\d{8}\/auto\/s3\/aws4_request$/);
    const expected = new AwsV4Signer({
      method,
      url: `${object}?X-Amz-Expires=900`,
      datetime: url.searchParams.get("X-Amz-Date")!,
      accessKeyId: "training-id",
      secretAccessKey: "training-secret",
      service: "s3",
      region: "auto",
      signQuery: true,
    });
    expect(url.searchParams.get("X-Amz-Signature")).toBe(await expected.signature());
  }
});

test("refuses unknown lessons, paths, inherited names and write methods", async () => {
  const staff = convexTest(schema, modules).withIdentity(STAFF);
  for (const lessonId of ["unknown", "../01-find-stock", "01-find-stock.mp4", "constructor", "toString", "__proto__"]) {
    expect(await staff.action(api.training.playbackUrl, { ...args, lessonId })).toBeNull();
  }
  await expect(staff.action(api.training.playbackUrl, { ...args, method: "PUT" } as never)).rejects.toThrow();
});

test.each(["BUCKET", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY"])("missing training %s never falls back to license storage", async (key) => {
  vi.stubEnv(`TIGRIS_TRAINING_${key}`, " ");
  const staff = convexTest(schema, modules).withIdentity(STAFF);
  expect(await staff.action(api.training.playbackUrl, args)).toBeNull();
});
