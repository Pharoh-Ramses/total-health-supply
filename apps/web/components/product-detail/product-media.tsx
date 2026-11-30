import Image from "next/image";

import { cn } from "@/lib/utils";

type ProductMediaProps = {
  src: string | null;
  alt: string;
  className?: string;
};

export function ProductMedia({ src, alt, className }: ProductMediaProps) {
  if (!src) {
    return (
      <div
        className={cn(
          "flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border border-border bg-surface text-border-strong md:h-64",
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
          className="size-12 md:size-14"
        >
          <path d="M12 3 4 7v10l8 4 8-4V7l-8-4Z" />
          <path d="m4 7 8 4 8-4M12 11v10" />
        </svg>
        <p className="font-display text-xs text-muted">No photo available</p>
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
