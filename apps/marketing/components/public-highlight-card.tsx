import { AppAnchor } from "@/components/app-anchor";
import { PublicHighlightImage } from "@/components/public-highlight-image";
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
        <PublicHighlightImage
          key={JSON.stringify([item.sku, item.imageUrl])}
          sku={item.sku}
          src={item.imageUrl}
          alt={item.imageAlt}
          priority={priority}
        />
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
