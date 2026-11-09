import { shopAssetUrl } from "@/lib/seo/asset-path";
import { cn } from "@/lib/utils";

type BrandLogoMarkProps = {
  className?: string;
};

export function BrandLogoMark({ className = "size-10" }: BrandLogoMarkProps) {
  return (
    <img
      src={shopAssetUrl("/ths-logo.svg")}
      alt=""
      className={cn("object-contain", className)}
      aria-hidden="true"
    />
  );
}
