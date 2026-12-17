"use client";

import { resolveProductImage } from "@ths/site-routing/product-illustrations";
import Image from "next/image";
import { useState } from "react";

import { getShopOrigin } from "@/lib/origins";

export function PublicHighlightImage({
  sku,
  src,
  alt,
  priority,
}: {
  sku: string;
  src: string | null;
  alt: string;
  priority: boolean;
}) {
  const [image, setImage] = useState(() => resolveProductImage({ sku, src }));
  if (!image) {
    return (
      <span className="flex size-full items-center justify-center font-display text-xs text-muted">
        No image
      </span>
    );
  }

  const illustrated = image.kind === "illustration";
  return (
    <>
      <Image
        key={image.src}
        src={illustrated ? `${getShopOrigin()}${image.src}` : image.src}
        onError={() => setImage(image.fallback)}
        unoptimized={illustrated}
        alt={alt}
        fill
        sizes="(max-width: 640px) 50vw, 280px"
        preload={priority}
        className="object-contain p-4"
      />
      {illustrated && (
        <span className="absolute bottom-2 left-2 rounded-sm bg-bg/95 px-1.5 py-0.5 font-display text-xs text-ink-secondary">
          AI illustration
        </span>
      )}
    </>
  );
}
