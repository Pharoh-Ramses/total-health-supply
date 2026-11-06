import { getLinkOrigins } from "@/lib/link-origins";
import { marketingHomeHref } from "@ths/site-routing";

import { BrandLogoMark } from "@/components/brand-logo-mark";
import { ZoneLink } from "@/components/zone-link";
import { LOGO_ALT } from "@/lib/nav-config";

export function SiteLogo({ compact = false }: { compact?: boolean }) {
  const home = marketingHomeHref(getLinkOrigins());
  return (
    <ZoneLink
      href={home}
      className="inline-flex shrink-0 items-center gap-2.5 sm:gap-3"
      aria-label={LOGO_ALT}
    >
      <BrandLogoMark className={compact ? "size-11" : "size-12 sm:size-14"} />
      <span className="flex flex-col gap-0 leading-none">
        <span
          className={[
            "font-display font-semibold tracking-tight text-primary",
            compact ? "text-sm" : "text-base sm:text-lg",
          ].join(" ")}
        >
          Total Health
        </span>
        <span
          className={[
            "-mt-1 font-display font-medium text-ink-secondary",
            compact ? "text-xs" : "text-sm sm:text-base",
          ].join(" ")}
        >
          Supply
        </span>
      </span>
    </ZoneLink>
  );
}
