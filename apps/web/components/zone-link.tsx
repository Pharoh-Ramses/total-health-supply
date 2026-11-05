import { shouldHardNavigate } from "@ths/site-routing";
import Link from "next/link";
import type { ComponentProps } from "react";

type ZoneLinkProps = Omit<ComponentProps<"a">, "href"> & {
  href: string;
};

export function ZoneLink({ href, ...props }: ZoneLinkProps) {
  const topology =
    process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY === "composite"
      ? "composite"
      : "standalone";
  if (shouldHardNavigate(href, topology)) {
    return <a href={href} {...props} />;
  }
  return <Link href={href} {...props} />;
}
