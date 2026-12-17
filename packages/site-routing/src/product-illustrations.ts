import { SHOP_ASSET_PREFIX } from "./public-site";

const illustrations = new Map([
  ["0035630", "catheter-kit"],
  ["004670", "clear-bandage"],
  ["004833", "waterproof-bandage"],
  ["01559401010", "lubricant-gel"],
  ["114350", "long-gloves"],
  ["1340__66446", "underpad"],
  ["142750", "green-gloves"],
  ["1510501", "infusion-set"],
  ["158307", "infusion-set"],
  ["159350", "blue-gloves"],
  ["1660", "iv-dressing"],
  ["17511/20", "pitcher"],
  ["1805", "respirator"],
  ["1805S", "respirator"],
  ["188400", "long-gloves"],
  ["1900__40519", "duckbill-mask"],
  ["19014", "blue-gloves"],
  ["205515", "blue-mask"],
  ["20686590", "surgical-gloves"],
  ["207313", "elastic-clips"],
  ["207460", "tan-wrap"],
  ["207461", "tan-wrap"],
  ["207602", "elastic-hook-loop"],
  ["20815", "tan-wrap"],
  ["20815C", "bright-wrap"],
  ["2081C", "bright-wrap"],
  ["2082S", "tan-wrap"],
  ["220526", "transport-vial"],
  ["27111", "safety-syringe"],
  ["2803__39994", "urine-strips"],
  ["2806", "urine-strips"],
  ["2883", "urine-strips"],
  ["305160", "open-cap-container"],
  ["31090", "surgical-gloves"],
  ["400804", "tube-closures"],
  ["43936", "blue-gloves"],
  ["4419T", "tourniquet"],
  ["4523__66722", "laceration-tray"],
  ["4LM-6184", "lavender-mask"],
  ["5.002.001", "swab-collection-kit"],
  ["50034", "vinyl-gloves"],
  ["5012.1", "red-biohazard-bags"],
  ["52103", "purple-gloves"],
  ["5613-7", "dermascope"],
  ["5613-7EU", "dermascope"],
  ["5613-EU", "dermascope"],
  ["5616L", "illuminator"],
  ["57477", "blue-gloves"],
  ["583116", "huber-set"],
  ["6034310", "blue-gloves"],
  ["6034314", "blue-gloves"],
  ["6515", "blue-gloves"],
  ["730-010", "control-swabs"],
  ["81110", "hydrogel"],
  ["821-BOSS", "cloth-underpad"],
  ["821-IB3436S", "green-underpad"],
  ["821-PL3436", "plaid-underpad"],
  ["8610__70513", "adult-wipes"],
  ["877", "foil-packet"],
  ["879__67578", "lubricating-jelly"],
  ["9666__44582", "cotton-gloves"],
  ["A50414", "island-dressing"],
  ["AT1027", "safety-lancet"],
  ["B34", "specimen-zip-bag"],
  ["CT5073G", "blue-gloves"],
  ["ETPC18", "exam-paper"],
  ["EXE 26050", "luer-lock-syringe"],
  ["GL-N103EPF-LG", "blue-gloves"],
  ["GLV-NIT-300", "blue-gloves"],
  ["HS-365", "underpad"],
  ["LABAC220606", "adhesive-bag"],
  ["MCK 16-8919", "lubricating-jelly"],
  ["MCK 2262", "sharps-container"],
  ["MCK 2266", "sharps-bin"],
  ["MCK 25-5723", "suture-removal"],
  ["ORP 0320-150F", "sharps-container"],
  ["P02-B1202-10-OR", "specimen-cup"],
  ["P700RF", "disinfectant-refill"],
  ["S8505", "water-bag"],
  ["SSBWCDXXL1", "burn-glove"],
  ["WON QODOA-10106EUO-I", "multi-panel"],
  ["WON WETG-114", "dip-card"],
  ["WOO-84688", "hcg-strip"],
  ["WOO-84898", "urine-strips"],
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
  if (!source.startsWith("/")) {
    try {
      new URL(source);
    } catch {
      return illustration;
    }
  }
  return { kind: "supplier" as const, src: source, fallback: illustration };
}
