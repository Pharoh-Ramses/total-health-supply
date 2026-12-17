import { SHOP_ASSET_PREFIX } from "./public-site";

const illustrations = new Map([
  ["004670", "clear-bandage"],
  ["004833", "waterproof-bandage"],
  ["1340__66446", "underpad"],
  ["205515", "blue-mask"],
  ["27111", "safety-syringe"],
  ["4419T", "tourniquet"],
  ["4523__66722", "laceration-tray"],
  ["4LM-6184", "lavender-mask"],
  ["5.002.001", "swab-collection-kit"],
  ["5012.1", "red-biohazard-bags"],
  ["730-010", "control-swabs"],
  ["8610__70513", "adult-wipes"],
  ["AT1027", "safety-lancet"],
  ["B34", "specimen-zip-bag"],
  ["ETPC18", "exam-paper"],
  ["EXE 26050", "luer-lock-syringe"],
  ["LABAC220606", "adhesive-bag"],
  ["MCK 16-8919", "lubricating-jelly"],
  ["MCK 2262", "sharps-container"],
  ["MCK 25-5723", "suture-removal"],
  ["P02-B1202-10-OR", "specimen-cup"],
  ["P700RF", "disinfectant-refill"],
  ["WOO-84688", "hcg-strip"],
  ["X2740", "large-transport-bag"],
]);

export function productIllustrationPath(sku: string | null): string | null {
  const name = sku && illustrations.get(sku);
  return name
    ? `${SHOP_ASSET_PREFIX}/product-illustrations/${name}.webp`
    : null;
}

export function resolveProductImage({
  sku,
  src,
}: {
  sku: string | null;
  src: string | null;
}) {
  const path = productIllustrationPath(sku);
  const illustration = path
    ? { kind: "illustration" as const, src: path, fallback: null }
    : null;
  const source = src?.trim();
  if (!source || source.startsWith("//")) return illustration;
  // Next rejects malformed sources before the image can fire an error event.
  if (!source.startsWith("/")) {
    try {
      new URL(source);
    } catch {
      return illustration;
    }
  }
  return { kind: "supplier" as const, src: source, fallback: illustration };
}
