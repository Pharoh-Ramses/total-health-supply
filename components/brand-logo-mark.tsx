import {
  BRAND_LOGO_LINKS,
  BRAND_LOGO_OVERPASSES,
  BRAND_LOGO_STROKE_WIDTH,
  brandLogoColor,
} from "@/lib/brand-logo-geometry";

type BrandLogoMarkProps = {
  className?: string;
};

export function BrandLogoMark({ className = "size-10" }: BrandLogoMarkProps) {
  return (
    <svg
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {BRAND_LOGO_LINKS.map((link) => (
        <path
          key={link.d}
          d={link.d}
          stroke={brandLogoColor(link.color)}
          strokeWidth={BRAND_LOGO_STROKE_WIDTH}
          strokeLinejoin="round"
        />
      ))}
      {BRAND_LOGO_OVERPASSES.map((overpass) => (
        <path
          key={overpass.d}
          d={overpass.d}
          stroke={brandLogoColor(overpass.color)}
          strokeWidth={BRAND_LOGO_STROKE_WIDTH}
          strokeLinecap="butt"
        />
      ))}
    </svg>
  );
}
