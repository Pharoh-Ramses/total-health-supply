import { InventoryDesk } from "./inventory-desk";

export default async function InventoryPage({
  searchParams,
}: {
  searchParams: Promise<{ sku?: string | string[] }>;
}) {
  const params = await searchParams;
  const raw = params.sku;
  const sku = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  return <InventoryDesk skuFilter={sku || undefined} />;
}
