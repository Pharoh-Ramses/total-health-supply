import Link from "next/link";
import type { ComponentProps } from "react";

import { resolvePublicHref } from "@/lib/links";

type AppAnchorProps = Omit<ComponentProps<"a">, "href"> & {
  href: string;
};

export function AppAnchor({ href, ...props }: AppAnchorProps) {
  const resolved = resolvePublicHref(href);
  if (resolved.kind === "marketing") {
    return <Link href={resolved.href} {...props} />;
  }
  return <a href={resolved.href} {...props} />;
}
