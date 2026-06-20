import {
  BRAND_LOGO_ARMS,
  BRAND_LOGO_BASE_ARM,
  BRAND_LOGO_CENTER,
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
      {BRAND_LOGO_ARMS.map(({ color, rotate }) => {
        const stroke = brandLogoColor(color);

        return (
          <g
            key={rotate}
            transform={`rotate(${rotate} ${BRAND_LOGO_CENTER} ${BRAND_LOGO_CENTER})`}
          >
            <path
              d={BRAND_LOGO_BASE_ARM.path}
              stroke={stroke}
              strokeWidth="4.25"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx={BRAND_LOGO_BASE_ARM.dot.cx}
              cy={BRAND_LOGO_BASE_ARM.dot.cy}
              r={BRAND_LOGO_BASE_ARM.dot.r}
              fill={stroke}
            />
          </g>
        );
      })}
    </svg>
  );
}
