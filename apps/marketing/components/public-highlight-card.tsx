import Image from "next/image";

import { AppAnchor } from "@/components/app-anchor";
import type { PublicHighlight } from "@/lib/highlights";
import { formatPrice } from "@/lib/utils";

type PublicHighlightCardProps = {
  item: PublicHighlight;
  priority?: boolean;
};

export function PublicHighlightCard({
  item,
  priority = false,
}: PublicHighlightCardProps) {
  const href = `/products/${encodeURIComponent(item.slug)}`;

  return (
    <article className="flex h-full flex-col rounded-xl border border-border bg-bg transition-[border-color,box-shadow,transform] duration-[var(--duration-normal)] hover:-translate-y-0.5 hover:border-border-strong hover:shadow-[var(--shadow-dropdown)] motion-reduce:transform-none">
      <AppAnchor
        href={href}
        className="relative block aspect-square overflow-hidden rounded-t-xl bg-surface"
      >
        {item.imageUrl ? (
          <Image
            src={item.imageUrl}
            alt={item.imageAlt}
            fill
            sizes="(max-width: 640px) 50vw, 280px"
            priority={priority}
            className="object-contain p-4"
          />
        ) : (
          <span className="flex size-full items-center justify-center font-display text-xs text-muted">
            No image
          </span>
        )}
      </AppAnchor>
      <div className="flex flex-1 flex-col gap-3 p-4">
        <div>
          <h3>
            <AppAnchor
              href={href}
              className="line-clamp-2 font-display text-sm font-semibold leading-snug text-ink hover:text-primary"
            >
              {item.title}
            </AppAnchor>
          </h3>
          <p className="mt-1 font-display text-xs text-muted">SKU {item.sku}</p>
        </div>
        <p className="mt-auto font-display text-lg font-semibold text-ink">
          {formatPrice(item.publicPrice)}
          {item.compareAtPrice != null ? (
            <span className="ml-2 font-display text-xs font-normal text-muted line-through">
              {formatPrice(item.compareAtPrice)}
            </span>
          ) : null}
        </p>
      </div>
    </article>
  );
}
