import Image from "next/image";
import Link from "next/link";

import { LOGO_ALT, LOGO_URL } from "@/lib/nav-config";

export function SiteLogo({ compact = false }: { compact?: boolean }) {
  const width = compact ? 88 : 110;
  const height = compact ? 61 : 76;

  return (
    <Link href="/" className="inline-flex shrink-0 items-center">
      <Image
        src={LOGO_URL}
        alt={LOGO_ALT}
        width={width}
        height={height}
        priority
        className="h-auto w-[88px] sm:w-[110px]"
      />
    </Link>
  );
}
