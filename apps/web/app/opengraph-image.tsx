import { ShareImage, shareImageAlt, shareImageContentType, shareImageSize } from "@/lib/seo/share-image";

export const alt = shareImageAlt;
export const size = shareImageSize;
export const contentType = shareImageContentType;

export default function OpenGraphImage() {
  return ShareImage();
}
