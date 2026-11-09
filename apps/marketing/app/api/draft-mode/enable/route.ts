import { validatePreviewUrl } from "@sanity/preview-url-secret";
import { perspectiveCookieName, variantCookieName } from "@sanity/preview-url-secret/constants";
import { draftMode, cookies } from "next/headers";
import { redirect } from "next/navigation";

import { previewRedirectPath } from "@/lib/cms/preview-path";
import { PAGE_BY_PATH_QUERY } from "@/lib/cms/queries";
import { readTokenClient } from "@/lib/cms/readers";

const PARTITIONED_COOKIE = "sanity-preview-partitioned";

export async function GET(request: Request) {
  const client = readTokenClient();
  if (!client) {
    return new Response("Draft preview is not configured.", { status: 503 });
  }

  let validation: Awaited<ReturnType<typeof validatePreviewUrl>>;
  try {
    validation = await validatePreviewUrl(client, request.url);
  } catch {
    return new Response("Draft preview could not be validated.", { status: 503 });
  }
  if (!validation.isValid) {
    return new Response("Invalid secret.", { status: 401 });
  }

  const path = previewRedirectPath(validation.redirectTo ?? "/");
  if (!path) {
    return new Response("Preview path is not allowed.", { status: 400 });
  }

  const slug = path === "/" ? "" : path.slice(1);
  const result = await client.fetch<{ count: number; page: { _id: string } | null }>(
    PAGE_BY_PATH_QUERY,
    { path, slug },
    { perspective: "drafts", useCdn: false, stega: false, cache: "no-store" },
  );
  if (result.count !== 1 || !result.page) {
    return new Response("Document not found.", { status: 404 });
  }

  const draft = await draftMode();
  if (!draft.isEnabled) draft.enable();

  const isSecure = process.env.NODE_ENV === "production";
  const partitioned =
    isSecure &&
    request.headers.get("sec-fetch-dest") === "iframe" &&
    request.headers.get("sec-fetch-site") === "cross-site";
  const cookieStore = await cookies();
  const bypass = cookieStore.get("__prerender_bypass")?.value;
  if (!bypass) {
    return new Response("Draft cookie was not issued.", { status: 503 });
  }

  const cookieOptions = {
    httpOnly: true,
    path: "/",
    secure: isSecure,
    sameSite: isSecure ? "none" : "lax",
    partitioned,
  } as const;

  cookieStore.set({ name: "__prerender_bypass", value: bypass, ...cookieOptions });
  if (validation.studioPreviewPerspective) {
    cookieStore.set({
      name: perspectiveCookieName,
      value: validation.studioPreviewPerspective,
      ...cookieOptions,
    });
  }
  if (validation.studioPreviewVariant) {
    cookieStore.set({
      name: variantCookieName,
      value: validation.studioPreviewVariant,
      ...cookieOptions,
    });
  } else {
    cookieStore.delete({ name: variantCookieName, ...cookieOptions });
  }
  if (partitioned) {
    cookieStore.set({
      name: PARTITIONED_COOKIE,
      value: "1",
      httpOnly: true,
      path: "/",
      secure: true,
      sameSite: "none",
      partitioned: true,
    });
  }

  redirect(path);
}
