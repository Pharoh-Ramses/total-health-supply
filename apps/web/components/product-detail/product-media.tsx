"use client";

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

export function ProductMedia({ src, alt, sku, unit, className }: ProductMediaProps) {
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) {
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

  return (
    <div
      className={cn(
        "relative isolate aspect-[4/3] max-h-[min(60vw,20rem)] w-full overflow-hidden rounded-xl border border-border bg-image-plate md:aspect-square md:max-h-none",
        className,
      )}
    >
      <Image
        src={src}
        onError={() => setFailed(src)}
        alt={alt}
        fill
        sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 640px"
        loading="eager"
        fetchPriority="high"
        className="object-contain p-4 mix-blend-multiply md:p-8"
      />
    </div>
  );
}
