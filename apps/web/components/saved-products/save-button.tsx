"use client";

import { useState } from "react";

import { useSavedProducts } from "@/components/saved-products/saved-products-provider";
import type { SaveableProduct } from "@/lib/saved-products/browser-store";
import { cn } from "@/lib/utils";

type SaveButtonProps = {
  product: SaveableProduct;
  /** `icon` names the product for screen readers, since a card shows only the bookmark. */
  variant: "icon" | "labeled";
  className?: string;
  /** Runs once the save or removal has settled. */
  onToggled?: () => void;
};

export function SaveButton({
  product,
  variant,
  className,
  onToggled,
}: SaveButtonProps) {
  const { ready, isSaved, toggle } = useSavedProducts();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const saved = isSaved(product._id);
  const label = saved ? "Saved" : "Save";

  async function onClick() {
    setBusy(true);
    setFailed(false);
    try {
      const succeeded = await toggle(product);
      if (succeeded) onToggled?.();
      else setFailed(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-pressed={variant === "icon" ? saved : undefined}
        disabled={!ready || busy}
        onClick={onClick}
        title={variant === "icon" ? label : undefined}
        className={cn(
          "z-10 inline-flex shrink-0 items-center justify-center rounded-md border font-display font-medium transition-colors duration-[var(--duration-fast)]",
          "disabled:cursor-default",
          saved
            ? "border-primary/30 bg-primary-subtle text-primary"
            : "border-border bg-bg text-ink-secondary hover:border-border-strong hover:text-ink",
          variant === "icon" ? "size-10 sm:size-9" : "h-10 gap-1.5 px-3 text-sm sm:h-9",
          className,
        )}
      >
        <BookmarkIcon filled={saved} />
        {variant === "icon" ? (
          <span className="sr-only">Save {product.title}</span>
        ) : (
          label
        )}
      </button>
      {failed ? (
        <span role="alert" className="block text-xs text-danger">
          Could not update this saved product. Try again.
        </span>
      ) : null}
    </>
  );
}

function BookmarkIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinejoin="round"
      className="size-4"
      aria-hidden
    >
      <path d="M6 4h12v16l-6-4-6 4V4Z" />
    </svg>
  );
}
