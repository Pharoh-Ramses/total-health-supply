"use client";

import { resolveProductImage } from "@ths/site-routing/product-illustrations";
import Image from "next/image";
import { useState } from "react";

import { cn } from "@/lib/utils";

type ProductMediaProps = {
  src: string | null;
  alt: string;
  sku: string | null;
  unit: string | null;
  className?: string;
};

export function ProductMedia(props: ProductMediaProps) {
  return <ProductFigure key={JSON.stringify([props.sku, props.src])} {...props} />;
}

function ProductFigure({ src, alt, sku, unit, className }: ProductMediaProps) {
  const [image, setImage] = useState(() => resolveProductImage({ sku, src }));
  if (!image) {
    return (
      <div
        className={cn(
          "flex min-h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border border-border bg-surface p-5 text-center text-muted md:min-h-64",
          className,
        )}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
          aria-hidden
          className="size-8 md:size-10"
        >
          <path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" />
          <path d="m4 7 8 4 8-4M12 11v10" />
        </svg>
        {sku && <p className="max-w-full break-words font-display text-sm font-semibold text-ink">SKU {sku}</p>}
        {unit && <p className="max-w-full break-words text-sm text-ink-secondary">{unit}</p>}
        <p className="font-display text-xs">No photo available</p>
      </div>
    );
  }

  const illustrated = image.kind === "illustration";
  return (
    <figure>
      <div
        className={cn(
          "relative isolate aspect-[4/3] max-h-[min(60vw,20rem)] w-full overflow-hidden rounded-xl border border-border bg-image-plate md:aspect-square md:max-h-none",
          className,
        )}
      >
        <Image
          key={image.src}
          src={image.src}
          onError={() => setImage(image.fallback)}
          unoptimized={illustrated}
          alt={alt}
          fill
          sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 640px"
          loading="eager"
          fetchPriority="high"
          className="object-contain p-4 mix-blend-multiply md:p-8"
        />
      </div>
      {illustrated && (
        <figcaption className="mt-2 text-center text-xs text-muted">
          <span className="font-medium text-ink-secondary">AI illustration</span>.
          The actual product and packaging may look different.
        </figcaption>
      )}
    </figure>
  );
}
