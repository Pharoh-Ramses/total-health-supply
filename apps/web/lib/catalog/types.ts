export type StockStatus = "instock" | "outofstock" | "onbackorder";

export type ProductAttribute = {
  name: string;
  slug?: string | null;
  visible?: boolean;
  usedForVariations?: boolean;
  options?: string[];
};

export type ProductVariation = {
  wooCommerceId: number;
  skuId?: string | null;
  slug?: string | null;
  sku: string | null;
  name: string | null;
  descriptionHtml?: string | null;
  packaging?: string | null;
  sellingUnit?: string | null;
  attributes: Array<{ name: string; option: string }>;
  price: number | null;
  regularPrice: number | null;
  salePrice: number | null;
  onSale: boolean;
  stockStatus: StockStatus;
  manageStock: boolean;
  stockQuantity: number | null;
  imageUrl: string | null;
  imageAlt: string | null;
};

export type ProductListItem = {
  _id: string;
  title: string;
  slug: string;
  sku: string | null;
  price: number | null;
  regularPrice: number | null;
  packaging?: string | null;
  sellingUnit?: string | null;
  onSale: boolean;
  stockStatus: StockStatus;
  productType?: string | null;
  variationCount?: number | null;
  minVariationPrice?: number | null;
  maxVariationPrice?: number | null;
  primaryAttributeName?: string | null;
  imageUrl: string | null;
  imageAlt: string | null;
  /** provider_only is a prescription (Rx) product, paid by invoice. */
  distributionClass?: "otc" | "provider_only" | "restricted" | "unclassified";
};

export type ProductDetail = ProductListItem & {
  selectedSkuId?: string | null;
  shortDescriptionHtml: string | null;
  descriptionHtml: string | null;
  productType: string;
  manageStock: boolean;
  stockQuantity: number | null;
  weight: string | null;
  tags: string[];
  attributes: ProductAttribute[];
  variations: ProductVariation[];
  categories: Array<{ _id: string; title: string; slug: string }>;
  brand: { _id: string; title: string } | null;
};

export type CategoryItem = {
  _id: string;
  title: string;
  slug: string;
  productCount: number;
};

export type BrandItem = {
  _id: string;
  title: string;
  slug: string;
  productCount: number;
};

export type SearchResult = ProductListItem & {
  _score?: number;
  exactHref?: string;
};
