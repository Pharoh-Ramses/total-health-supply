import { openAsBlob } from "node:fs";
import path from "node:path";

import { requireWmsAccess } from "@/lib/require-wms-access";
import { courses } from "../../lessons";

function byteRange(header: string, size: number) {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(header);
  if (!match || (!match[1] && !match[2])) return null;

  const start = match[1] ? Number(match[1]) : Math.max(size - Number(match[2]), 0);
  const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  return start <= end ? { start, end } : null;
}

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  await requireWmsAccess();
  const { file } = await params;
  const course = courses.find(({ lessons }) =>
    lessons.some(({ id }) => file === `${id}.mp4` || file === `${id}.vtt`),
  );
  if (!course) return new Response(null, { status: 404 });

  const media = await openAsBlob(
    path.join(process.cwd(), "../../docs", `${course.id}-training`, file),
  );
  const headers = new Headers({
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "Content-Type": file.endsWith(".mp4") ? "video/mp4" : "text/vtt; charset=utf-8",
  });
  const range = request.method === "GET" && request.headers.get("range");
  let body = media;
  if (range) {
    const bounds = byteRange(range, media.size);
    if (!bounds) {
      headers.set("Content-Range", `bytes */${media.size}`);
      return new Response(null, { status: 416, headers });
    }
    const { start, end } = bounds;
    headers.set("Content-Range", `bytes ${start}-${end}/${media.size}`);
    body = media.slice(start, end + 1);
  }
  headers.set("Content-Length", String(body.size));
  return new Response(request.method === "HEAD" ? null : body.stream(), {
    status: range ? 206 : 200,
    headers,
  });
}

export const HEAD = GET;
