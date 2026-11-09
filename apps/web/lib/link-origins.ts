import { readLinkOrigins } from "@ths/site-routing";

export function getLinkOrigins() {
  return readLinkOrigins({
    NEXT_PUBLIC_MARKETING_URL: process.env.NEXT_PUBLIC_MARKETING_URL,
    NEXT_PUBLIC_SHOP_URL: process.env.NEXT_PUBLIC_SHOP_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
    NEXT_PUBLIC_THS_SITE_TOPOLOGY: process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY,
  });
}
