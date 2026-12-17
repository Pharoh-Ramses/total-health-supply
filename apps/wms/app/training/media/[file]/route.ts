import { openAsBlob } from "node:fs";
import path from "node:path";
import { auth } from "@clerk/nextjs/server";
import { api } from "@ths/backend/api";
import { fetchAction } from "convex/nextjs";

import { requireWmsAccess } from "@/lib/require-wms-access";
import { courses } from "../../lessons";

async function playbackUrl(lessonId: string, method: "GET" | "HEAD") {
  try {
    const { getToken, sessionClaims } = await auth();
    const token = sessionClaims?.aud === "convex" ? await getToken() : await getToken({ template: "convex" });
    if (!token) return null;
    return await fetchAction(api.training.playbackUrl, { lessonId, method }, { token });
  } catch {
    return null;
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  await requireWmsAccess();
  const { file } = await params;
  const course = courses.find(({ lessons }) =>
    lessons.some(({ id }) => file === `${id}.mp4` || file === `${id}.vtt`),
  );
  if (!course) return new Response(null, { status: 404 });

  const headers = new Headers({ "Cache-Control": "private, no-store" });
  const { name: lessonId, ext } = path.parse(file);
  if (ext === ".mp4") {
    const url = await playbackUrl(lessonId, request.method === "HEAD" ? "HEAD" : "GET");
    if (!url) return new Response(null, { status: 503, headers });
    headers.set("Location", url);
    return new Response(null, { status: 307, headers });
  }

  const transcript = await openAsBlob(
    path.join(process.cwd(), "../../docs", `${course.id}-training`, `${lessonId}.vtt`),
  );
  headers.set("Content-Type", "text/vtt; charset=utf-8");
  headers.set("Content-Length", String(transcript.size));
  return new Response(request.method === "HEAD" ? null : transcript.stream(), { headers });
}

export const HEAD = GET;
