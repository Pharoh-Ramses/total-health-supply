"use client";

import Image from "next/image";
import { useState } from "react";

import { cn } from "@/lib/utils";

export function ProductImage({
  src,
  alt,
  size,
  fill,
  priority,
  frameClassName,
  className = "",
}: {
  src: string | null;
  alt: string;
  size: number;
  fill?: boolean;
  priority?: boolean;
  frameClassName?: string;
  className?: string;
}) {
  const frame =
    frameClassName ?? "size-14 shrink-0 rounded-md p-1 sm:size-[72px]";

  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) {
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
        {fill && <span className="text-center text-xs">No photo available</span>}
      </div>
    );
  }

  if (fill) {
    return (
      <Image
        src={src}
        onError={() => setFailed(src)}
        alt={alt}
        fill
        sizes="(max-width: 640px) 46vw, 280px"
        priority={priority}
        className={cn("mix-blend-multiply", className)}
      />
    );
  }

  return (
    <span
      className={cn(
        "relative isolate block overflow-hidden bg-image-plate",
        frame,
        className,
      )}
    >
      <Image
        src={src}
        onError={() => setFailed(src)}
        alt={alt}
        width={size}
        height={size}
        sizes={`${size}px`}
        priority={priority}
        className="size-full object-contain mix-blend-multiply"
      />
    </span>
  );
}
