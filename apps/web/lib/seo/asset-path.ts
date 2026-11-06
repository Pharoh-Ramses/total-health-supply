import { shopOwnedAssetPath, type PublicTopologyKind } from "@ths/site-routing";

export function shopTopology(): PublicTopologyKind {
  return process.env.NEXT_PUBLIC_THS_SITE_TOPOLOGY === "composite" ? "composite" : "standalone";
}

export function shopAssetUrl(file: string): string {
  return shopOwnedAssetPath(file, shopTopology());
}
