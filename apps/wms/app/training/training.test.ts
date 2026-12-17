import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { getFunctionName } from "convex/server";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, test, vi } from "vitest";

import { WMS_ADMIN_ORG_SLUG } from "@/lib/wms-org";
import { parseTrainingCues } from "@/scripts/training-cues";

import videos from "../../../../packages/backend/training-videos.json";
import { courses } from "./lessons";
import { GET, HEAD } from "./media/[file]/route";
import TrainingPage from "./page";

const { auth, protect, getToken, fetchAction } = vi.hoisted(() => ({
  auth: vi.fn(),
  protect: vi.fn(),
  getToken: vi.fn(),
  fetchAction: vi.fn(),
}));
vi.mock("@clerk/nextjs/server", () => ({ auth: Object.assign(auth, { protect }) }));
vi.mock("convex/nextjs", () => ({ fetchAction }));
vi.mock("next/navigation", () => ({
  redirect: (path: string) => {
    throw new Error(`REDIRECT:${path}`);
  },
}));
beforeEach(() => {
  vi.clearAllMocks();
  protect.mockResolvedValue({ userId: "staff", orgId: "org_1", orgSlug: WMS_ADMIN_ORG_SLUG });
  auth.mockResolvedValue({ sessionClaims: {}, getToken });
  getToken.mockResolvedValue("staff-token");
});

function request(file: string, range?: string, method = "GET") {
  const req = new Request(`https://wms.test/training/media/${file}`, {
    method,
    headers: range ? { Range: range } : {},
  });
  return (method === "HEAD" ? HEAD : GET)(req, { params: Promise.resolve({ file }) });
}

async function renderTraining(lesson?: string | string[]) {
  const page = await TrainingPage({ searchParams: Promise.resolve({ lesson }) });
  return renderToStaticMarkup(page);
}

const video = "01-find-stock.mp4";
const inventoryIds = [
  "01-find-stock",
  "02-receive-delivery",
  "03-correct-receipt",
  "04-physical-count",
];
const orderIds = ["01-manual-order", "02-payment-stock", "03-dispatch-order", "04-cancel-order"];
const lessons = courses.flatMap((course) => course.lessons);

test("courses and lessons have unique IDs that work in links and filenames", () => {
  for (const { id } of [...courses, ...lessons]) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  expect(new Set(courses.map(({ id }) => id)).size).toBe(courses.length);
  expect(new Set(lessons.map(({ id }) => id)).size).toBe(lessons.length);
});

test("the video manifest covers exactly the lessons and matches any local video bytes", async () => {
  const digests = new Map(Object.entries(videos));
  expect([...digests.keys()]).toEqual(lessons.map(({ id }) => id).sort());
  for (const course of courses) {
    for (const { id } of course.lessons) {
      const digest = digests.get(id);
      expect(digest).toMatch(/^[0-9a-f]{64}$/);
      const file = `../../docs/${course.id}-training/${id}.mp4`;
      if (existsSync(file)) expect(digest).toBe(createHash("sha256").update(await readFile(file)).digest("hex"));
    }
  }
});

test("a direct lesson link checks the staff organization before rendering", async () => {
  const searchParams = Promise.resolve({ lesson: "03-dispatch-order" });
  protect.mockRejectedValueOnce(new Error("signed out"));
  await expect(TrainingPage({ searchParams })).rejects.toThrow("signed out");
  protect.mockResolvedValueOnce({ userId: "user", orgId: "org_2", orgSlug: "other" });
  await expect(TrainingPage({ searchParams })).rejects.toThrow("REDIRECT:/access");
});

test.each(inventoryIds)(
  "the original %s link still opens the inventory video and transcript",
  async (id) => {
    const html = await renderTraining(id);
    expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*>Inventory management<\/a>/);
    expect(html).toContain(`src="/training/media/${id}.mp4"`);
    expect(html).toContain(`src="/training/media/${id}.vtt"`);
  },
);

test("switching courses opens the first lesson and lists only that course's lessons", async () => {
  const inventory = await renderTraining("03-correct-receipt");
  expect(inventory).toMatch(/<h1[^>]*>Training<\/h1>/);
  expect(inventory).toMatch(/href="\/training\?lesson=01-manual-order"[^>]*>Order management<\/a>/);
  for (const id of inventoryIds) expect(inventory).toContain(`href="/training?lesson=${id}"`);
  expect(inventory).not.toContain("Create a manual order");

  const orders = await renderTraining("01-manual-order");
  expect(orders).toMatch(/href="\/training\?lesson=01-find-stock"[^>]*>Inventory management<\/a>/);
  expect(orders).toContain('src="/training/media/01-manual-order.mp4"');
  expect(orders).not.toContain("Find free stock");
  for (const id of orderIds) expect(orders).toContain(`href="/training?lesson=${id}"`);
});

test("a direct order lesson link selects the course, video and transcript", async () => {
  const html = await renderTraining("03-dispatch-order");
  expect(html).toMatch(/<a[^>]*aria-current="page"[^>]*>Order management<\/a>/);
  expect(html).toContain('src="/training/media/03-dispatch-order.mp4"');
  expect(html).toContain('src="/training/media/03-dispatch-order.vtt"');
  expect(html).not.toContain(`src="/training/media/${video}"`);
});

test("missing, unknown and repeated lesson IDs fall back to the first inventory lesson", async () => {
  for (const lesson of [undefined, "unknown", ["03-dispatch-order", "04-cancel-order"]]) {
    const html = await renderTraining(lesson);
    expect(html).toContain(`src="/training/media/${video}"`);
    expect(html).toContain("Find free stock");
  }
});

test.each([
  [video, "GET"],
  [video, "HEAD"],
  ["01-find-stock.vtt", "GET"],
  ["03-dispatch-order.mp4", "GET"],
  ["03-dispatch-order.vtt", "GET"],
])("requires staff access for %s (%s)", async (file, method) => {
  protect.mockRejectedValueOnce(new Error("signed out"));
  await expect(request(file, undefined, method)).rejects.toThrow("signed out");
  protect.mockResolvedValueOnce({ userId: "user", orgId: "org_2", orgSlug: "other" });
  await expect(request(file, undefined, method)).rejects.toThrow("REDIRECT:/access");
  expect(getToken).not.toHaveBeenCalled();
  expect(fetchAction).not.toHaveBeenCalled();
});

test.each(lessons)("redirects $title video requests privately with a method-specific URL", async ({ id }) => {
  for (const method of ["GET", "HEAD"]) {
    const url = `https://t3.storage.dev/training/${id}/video.mp4?signature=${method}`;
    fetchAction.mockResolvedValueOnce(url);
    const response = await request(`${id}.mp4`, method === "GET" ? "bytes=42-" : undefined, method);
    expect(response.status).toBe(307);
    expect(response.body).toBeNull();
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.get("location")).toBe(url);
    expect(getToken).toHaveBeenLastCalledWith({ template: "convex" });
    const [action, args, options] = fetchAction.mock.lastCall!;
    expect(getFunctionName(action)).toBe("training:playbackUrl");
    expect(args).toEqual({ lessonId: id, method });
    expect(options).toEqual({ token: "staff-token" });
  }
});

test("uses the session token when Clerk already targets Convex", async () => {
  auth.mockResolvedValueOnce({ sessionClaims: { aud: "convex" }, getToken });
  fetchAction.mockResolvedValueOnce("https://t3.storage.dev/training/video.mp4");
  expect((await request(video)).status).toBe(307);
  expect(getToken).toHaveBeenCalledWith();
});

test.each(lessons)("serves the $title transcript locally without a Convex token", async ({ id, seconds }) => {
  const transcript = await request(`${id}.vtt`);
  expect(transcript.status).toBe(200);
  expect(transcript.headers.get("content-type")).toContain("text/vtt");
  expect(transcript.headers.get("cache-control")).toBe("private, no-store");
  const metadata = await request(`${id}.vtt`, undefined, "HEAD");
  expect(metadata.status).toBe(200);
  expect(metadata.body).toBeNull();
  expect(metadata.headers.get("content-length")).toBe(transcript.headers.get("content-length"));
  const cues = parseTrainingCues(await transcript.text());
  expect(Math.abs(cues[cues.length - 1].end / 1000 - seconds)).toBeLessThan(0.1);
  expect(getToken).not.toHaveBeenCalled();
  expect(fetchAction).not.toHaveBeenCalled();
});

test.each([
  "WEBVTT",
  "WEBVTT\n\n00:00:00.000 --> 00:00:02.000",
  "WEBVTT\n\n00:00:00.000 --> 00:00:00.500\nToo short",
  "WEBVTT\n\n00:00:01.000 --> 00:00:02.000\nGap",
  "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nOne\n\n00:00:01.500 --> 00:00:04.000\nOverlap",
])("rejects incomplete or mistimed narration cues (%#)", (source) => {
  expect(() => parseTrainingCues(source)).toThrow();
});

test("missing and failed token requests never call Convex", async () => {
  getToken.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("Clerk down"));
  expect((await request(video)).status).toBe(503);
  expect((await request(video)).status).toBe(503);
  expect(fetchAction).not.toHaveBeenCalled();
});

test("an unavailable signer or failed action returns a private error without a redirect", async () => {
  fetchAction.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("Convex down"));
  for (const method of ["GET", "HEAD"]) {
    const response = await request(video, undefined, method);
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(response.headers.has("location")).toBe(false);
    expect(response.body).toBeNull();
  }
});

test("only serves files from the lesson list", async () => {
  for (const file of ["index.html", "unknown.mp4", "constructor.mp4", "../01-find-stock.vtt", `../${video}`, `${video}.vtt`]) {
    expect((await request(file)).status).toBe(404);
  }
  expect(getToken).not.toHaveBeenCalled();
  expect(fetchAction).not.toHaveBeenCalled();
});
