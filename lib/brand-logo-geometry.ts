export const BRAND_LOGO_CENTER = 24;

export const BRAND_LOGO_BASE_ARM = {
  path: "M17 22 L17 15 A7 7 0 0 1 24 8.5 L24 22",
  dot: { cx: 17, cy: 22, r: 3.25 },
};

export const BRAND_LOGO_ARMS = [
  { color: "gray" as const, rotate: 0 },
  { color: "primary" as const, rotate: 90 },
  { color: "gray" as const, rotate: 180 },
  { color: "primary" as const, rotate: 270 },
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
