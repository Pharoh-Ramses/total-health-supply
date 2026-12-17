"use client";

import { resolveProductImage } from "@ths/site-routing/product-illustrations";
import Image from "next/image";
import { useState } from "react";

import { cn } from "@/lib/utils";

type ProductImageProps = {
  sku: string | null;
  src: string | null;
  alt: string;
  size: number;
  layout?: "grid" | "row" | "thumbnail";
  priority?: boolean;
  frameClassName?: string;
  className?: string;
};

export function ProductImage(props: ProductImageProps) {
  return (
    <ProductImageFrame
      key={JSON.stringify([props.sku, props.src])}
      {...props}
    />
  );
}

function ProductImageFrame({
  sku,
  src,
  alt,
  size,
  layout = "thumbnail",
  priority,
  frameClassName,
  className = "",
}: ProductImageProps) {
  const [image, setImage] = useState(() => resolveProductImage({ sku, src }));
  const fill = layout === "grid";
  const frame =
    frameClassName ?? "size-14 shrink-0 rounded-md p-1 sm:size-[72px]";

  if (!image) {
    return (
      <div
        className={cn(
          "flex flex-col items-center justify-center gap-2 bg-image-plate text-muted",
          fill ? "absolute inset-0" : frame,
          className,
        )}
        aria-hidden
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          strokeLinejoin="round"
          className={fill ? "size-12 sm:size-14" : "size-7"}
        >
          <path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" />
          <path d="m4 7 8 4 8-4M12 11v10" />
        </svg>
        {fill && (
          <span className="text-center text-xs">No photo available</span>
        )}
      </div>
    );
  }

  const illustrated = image.kind === "illustration";
  const caption =
    illustrated && layout === "thumbnail"
      ? `AI illustration of ${alt}`
      : undefined;
  const content = (
    <>
      <Image
        key={image.src}
        src={image.src}
        onError={() => setImage(image.fallback)}
        unoptimized={illustrated}
        alt={caption ?? alt}
        title={caption}
        fill={fill}
        width={fill ? undefined : size}
        height={fill ? undefined : size}
        sizes={fill ? "(max-width: 640px) 46vw, 280px" : `${size}px`}
        preload={priority}
        className={cn(
          "mix-blend-multiply",
          fill ? className : "size-full object-contain",
          illustrated && layout === "row" && "pb-2",
        )}
      />
      {caption ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-0 left-0 rounded-tr bg-bg/95 px-1 font-display text-[0.625rem] font-semibold leading-4 text-ink"
        >
          AI
        </span>
      ) : (
        illustrated && (
          <span
            className={cn(
              "absolute bg-bg/95 font-display text-ink-secondary",
              fill
                ? "bottom-2 left-2 rounded-sm px-1.5 py-0.5 text-xs"
                : "inset-x-0 bottom-0 text-center text-[0.625rem] leading-tight tracking-tight",
            )}
          >
            AI illustration
          </span>
        )
      )}
    </>
  );

  if (fill) return content;
  return (
    <span
      className={cn(
        "relative isolate block overflow-hidden bg-image-plate",
        frame,
        className,
      )}
    >
      {content}
    </span>
  );
}
