import { createImageUrlBuilder, type SanityImageSource } from "@sanity/image-url";

import { dataset, projectId } from "@/sanity/project";

const builder = createImageUrlBuilder({ projectId, dataset });

export function sanityImageUrl(
  source: SanityImageSource | null | undefined,
  width = 1600,
): string | null {
  if (!source) return null;
  try {
    return builder.image(source).width(width).auto("format").url();
  } catch {
    return null;
  }
}

export function imageSourceFromAsset(image: {
  asset: { _id: string } | null;
  crop?: SanityImageCrop | null;
  hotspot?: SanityImageHotspot | null;
} | null): SanityImageSource | null {
  if (!image?.asset?._id) return null;
  return {
    asset: { _ref: image.asset._id },
    crop: image.crop ?? undefined,
    hotspot: image.hotspot ?? undefined,
  };
}

type SanityImageCrop = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

type SanityImageHotspot = {
  x: number;
  y: number;
  height: number;
  width: number;
};
