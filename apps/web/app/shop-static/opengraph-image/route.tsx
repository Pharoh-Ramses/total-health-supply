import { ShareImage, shareImageContentType } from "@/lib/seo/share-image";

export const revalidate = 3600;

export function GET(): Response {
  const image = ShareImage();
  image.headers.set("content-type", shareImageContentType);
  image.headers.set("cache-control", "public, max-age=3600");
  return image;
}
