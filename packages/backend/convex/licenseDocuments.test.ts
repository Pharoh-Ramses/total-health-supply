import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { afterEach, expect, test, vi } from "vitest";

import { STAFF } from "../testing";
import { api, internal } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");
const ADA = { subject: "user_ada", email: "ada@bright.example", emailVerified: true };
const PDF = { name: "tx-license.pdf", contentType: "application/pdf", size: 120_000 };

afterEach(() => vi.unstubAllEnvs());

function tigris() {
  vi.stubEnv("TIGRIS_ACCESS_KEY_ID", "tid_test");
  vi.stubEnv("TIGRIS_SECRET_ACCESS_KEY", "tsec_test");
  vi.stubEnv("TIGRIS_BUCKET", "ths-licenses");
}

async function code(run: () => Promise<unknown>) {
  const error = await run().catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(ConvexError);
  const data = (error as ConvexError<unknown>).data;
  return (typeof data === "string" ? JSON.parse(data) : data).code as string;
}

test("without the Tigris keys, uploads and views report unavailable so the forms can say to email the license", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  const ada = t.withIdentity(ADA);
  expect(await ada.query(api.licenseDocuments.available, {})).toBe(false);
  expect(await ada.action(api.licenseDocuments.uploadUrl, PDF)).toEqual({ kind: "unavailable" });
  expect(await t.withIdentity(STAFF).action(api.licenseDocuments.staffUploadUrl, PDF)).toEqual({ kind: "unavailable" });
});

test("with the keys, an upload URL signs the type and size under the caller's own prefix, and only staff get a view URL", async () => {
  tigris();
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  const ada = t.withIdentity(ADA);
  const staff = t.withIdentity(STAFF);
  expect(await ada.query(api.licenseDocuments.available, {})).toBe(true);

  const upload = await ada.action(api.licenseDocuments.uploadUrl, PDF);
  if (upload.kind !== "ready") throw new Error("expected an upload URL");
  expect(upload.key).toMatch(/^license-documents\/user_ada\/[0-9a-f-]{36}$/);
  const url = new URL(upload.url);
  expect(url.origin + url.pathname).toBe(`https://t3.storage.dev/ths-licenses/${upload.key}`);
  expect(url.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
  expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
  const staffUpload = await staff.action(api.licenseDocuments.staffUploadUrl, PDF);
  expect(staffUpload.kind === "ready" && staffUpload.key).toMatch(/^license-documents\/staff\//);

  expect(await code(() => ada.action(api.licenseDocuments.uploadUrl, { ...PDF, contentType: "text/html" }))).toBe("invalid_document");
  expect(await code(() => ada.action(api.licenseDocuments.uploadUrl, { ...PDF, size: 10 * 1024 * 1024 + 1 }))).toBe("invalid_document");

  const clientId = await t.run(async (ctx) =>
    ctx.db.insert("clients", {
      slug: "bright",
      name: "Bright",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      licenses: [
        {
          state: "TX",
          number: "D-1",
          practitioner: "Dr. Ada",
          document: { key: upload.key, ...PDF },
          review: { status: "requested", at: 1, by: "ada@bright.example" },
        },
      ],
    }),
  );
  expect(await code(() => ada.action(api.licenseDocuments.viewUrl, { clientId, state: "TX", key: upload.key }))).toBe("forbidden");
  const view = await staff.action(api.licenseDocuments.viewUrl, { clientId, state: "TX", key: upload.key });
  if (view.kind !== "ready") throw new Error("expected a view URL");
  const viewed = new URL(view.url);
  expect(viewed.pathname).toBe(`/ths-licenses/${upload.key}`);
  expect(viewed.searchParams.get("X-Amz-Expires")).toBe("300");
  expect(viewed.searchParams.get("response-content-disposition")).toBe(`inline; filename="tx-license.pdf"; filename*=UTF-8''tx-license.pdf`);
  expect(await staff.action(api.licenseDocuments.viewUrl, { clientId, state: "OK", key: upload.key })).toEqual({ kind: "changed" });
});

test("staff open the document a card showed by its key: the current license's, a renewal's, or a past record's, and a replaced one reports changed", async () => {
  tigris();
  const t = convexTest(schema, modules);
  await t.mutation(internal.seed.demo, {});
  const staff = t.withIdentity(STAFF);
  const doc = (id: string, name: string) => ({ key: `license-documents/user_ada/${id}`, name, contentType: "application/pdf", size: 1000 });
  const current = doc("0f8fad5b-d9cb-469f-a165-70867728950e", "current.pdf");
  const renewed = doc("1f8fad5b-d9cb-469f-a165-70867728950e", "renewed.pdf");
  const past = doc("2f8fad5b-d9cb-469f-a165-70867728950e", "past.pdf");
  const gone = doc("3f8fad5b-d9cb-469f-a165-70867728950e", "gone.pdf");
  const clientId = await t.run(async (ctx) =>
    ctx.db.insert("clients", {
      slug: "bright",
      name: "Bright",
      status: "active",
      listsOtc: true,
      listsProviderOnly: false,
      hideSupplierIdentity: false,
      licenses: [
        {
          state: "TX",
          number: "D-2",
          document: current,
          review: { status: "verified", at: 5, by: "user_staff", expiresOn: "2030-06-30" },
          renewal: { number: "D-3", practitioner: "Dr. Ada", document: renewed, at: 6, by: "ada@bright.example" },
          history: [{ number: "D-1", document: past, review: { status: "requested", at: 1, by: "ada@bright.example" } }],
        },
      ],
    }),
  );
  for (const shown of [current, renewed, past]) {
    const view = await staff.action(api.licenseDocuments.viewUrl, { clientId, state: "TX", key: shown.key });
    expect(view.kind === "ready" && new URL(view.url).pathname).toBe(`/ths-licenses/${shown.key}`);
  }
  expect(await staff.action(api.licenseDocuments.viewUrl, { clientId, state: "TX", key: gone.key })).toEqual({ kind: "changed" });
});
