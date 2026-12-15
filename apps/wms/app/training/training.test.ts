import { readFile } from "node:fs/promises";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import { WMS_ADMIN_ORG_SLUG } from "@/lib/wms-org";

import { lessons } from "./lessons";
import { GET, HEAD } from "./media/[file]/route";
import TrainingPage from "./page";

const protect = vi.hoisted(() => vi.fn());
vi.mock("@clerk/nextjs/server", () => ({ auth: { protect } }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));
protect.mockResolvedValue({ userId: "staff", orgId: "org_1", orgSlug: WMS_ADMIN_ORG_SLUG });

function request(file: string, range?: string, method = "GET") {
  const req = new Request(`https://wms.test/training/media/${file}`, {
    method,
    headers: range ? { Range: range } : {},
  });
  return (method === "HEAD" ? HEAD : GET)(req, { params: Promise.resolve({ file }) });
}

const video = `${lessons[0].id}.mp4`;

test("a direct lesson link checks the staff organization before rendering", async () => {
  const searchParams = Promise.resolve({ lesson: lessons[2].id });
  protect.mockRejectedValueOnce(new Error("signed out"));
  await expect(TrainingPage({ searchParams })).rejects.toThrow("signed out");
  protect.mockResolvedValueOnce({ userId: "user", orgId: "org_2", orgSlug: "other" });
  await expect(TrainingPage({ searchParams })).rejects.toThrow("REDIRECT:/access");
});

test("a lesson link opens that video with its transcript and links to the rest", async () => {
  const selected = lessons[2].id;
  const page = await TrainingPage({ searchParams: Promise.resolve({ lesson: selected }) });
  const html = renderToStaticMarkup(page);
  for (const { id } of lessons) expect(html).toContain(`href="/training?lesson=${id}"`);
  expect(html).toContain(`src="/training/media/${selected}.mp4"`);
  expect(html).toContain(`src="/training/media/${selected}.vtt"`);
  expect(html).not.toContain(`src="/training/media/${video}"`);
});

test.each([
  [video, "GET"],
  [video, "HEAD"],
  [`${lessons[0].id}.vtt`, "GET"],
])("requires staff access for %s (%s)", async (file, method) => {
  protect.mockRejectedValueOnce(new Error("signed out"));
  await expect(request(file, undefined, method)).rejects.toThrow("signed out");
  protect.mockResolvedValueOnce({ userId: "user", orgId: "org_2", orgSlug: "other" });
  await expect(request(file, undefined, method)).rejects.toThrow("REDIRECT:/access");
});

test.each(lessons)("serves the $title video and transcript privately", async ({ id }) => {
  const metadata = await request(`${id}.mp4`, undefined, "HEAD");
  expect(metadata.status).toBe(200);
  expect(metadata.body).toBeNull();
  expect(metadata.headers.get("content-type")).toBe("video/mp4");
  expect(metadata.headers.get("accept-ranges")).toBe("bytes");
  expect(metadata.headers.get("cache-control")).toContain("private");
  const beginning = await request(`${id}.mp4`, "bytes=0-7");
  expect(beginning.status).toBe(206);
  expect(beginning.headers.get("content-range")).toBe(
    `bytes 0-7/${metadata.headers.get("content-length")}`,
  );
  expect((await beginning.text()).slice(4)).toBe("ftyp");

  const transcript = await request(`${id}.vtt`);
  expect(transcript.status).toBe(200);
  expect(transcript.headers.get("content-type")).toContain("text/vtt");
  expect(transcript.headers.get("cache-control")).toContain("private");
  expect(await transcript.text()).toMatch(/^WEBVTT\s+00:00:00\.000 --> /);
});

test("seeks into a video and clamps requests past the end", async () => {
  const bytes = await readFile(`../../docs/inventory-training/${video}`);
  const start = bytes.length - 32;
  for (const range of [`bytes=${start}-`, `bytes=${start}-${bytes.length + 1}`, "bytes=-32"]) {
    const response = await request(video, range);
    expect(response.status).toBe(206);
    expect(response.headers.get("content-length")).toBe("32");
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes.subarray(start));
  }
  const outside = await request(video, `bytes=${bytes.length}-`);
  expect(outside.status).toBe(416);
  expect(outside.headers.get("content-range")).toBe(`bytes */${bytes.length}`);
});

test("only serves files from the lesson list", async () => {
  for (const file of ["index.html", "unknown.mp4", `../${video}`, `${video}.vtt`]) {
    expect((await request(file)).status).toBe(404);
  }
});
