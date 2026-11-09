import { getLinkOrigins } from "@/lib/link-origins";
import { resolveShopHref, shouldHardNavigate } from "@ths/site-routing";
import Link from "next/link";
import type { ComponentProps } from "react";

type ZoneLinkProps = Omit<ComponentProps<"a">, "href"> & {
  href: string;
};

export function ZoneLink({ href, ...props }: ZoneLinkProps) {
  const resolved = resolveShopHref(href, getLinkOrigins());
  const topology =
    process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY === "composite"
      ? "composite"
      : "standalone";
  if (shouldHardNavigate(resolved, topology)) {
    return <a href={resolved} {...props} />;
  }
  return <Link href={resolved} {...props} />;
}
