export const BRAND_LOGO_STROKE_WIDTH = 5.25;

/** Closed stadium links that interlock into a plus. */
export const BRAND_LOGO_LINKS = [
  {
    color: "primary" as const,
    d: "M12 18 A6 6 0 0 0 12 30 L36 30 A6 6 0 0 0 36 18 Z",
  },
  {
    color: "gray" as const,
    d: "M18 12 A6 6 0 0 1 30 12 L30 36 A6 6 0 0 1 18 36 Z",
  },
];

/**
 * Horizontal overpasses that put the blue link over the gray one at
 * opposite corners, so the plus reads as interwoven instead of stacked.
 */
export const BRAND_LOGO_OVERPASSES = [
  { color: "primary" as const, d: "M26.5 18 L33.5 18" },
  { color: "primary" as const, d: "M14.5 30 L21.5 30" },
];

/** Hex colors for contexts that cannot use CSS variables (favicons, OG images). */
export const BRAND_LOGO_HEX_COLORS = {
  primary: "#4DA3DB",
  gray: "#A3A3A3",
} as const;

export type BrandLogoColorKey = keyof typeof BRAND_LOGO_HEX_COLORS;

export function brandLogoColor(
  key: BrandLogoColorKey,
  format: "css" | "hex" = "css",
): string {
  if (format === "hex") {
    return BRAND_LOGO_HEX_COLORS[key];
  }

  return key === "primary" ? "var(--color-primary)" : "var(--color-logo-gray)";
}
