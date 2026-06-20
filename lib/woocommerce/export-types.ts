export interface WooExportCategory {
  wooCommerceId: number;
  title: string;
  slug: string;
  parentWooCommerceId: number | null;
  description: string;
}

export interface WooExportBrand {
  wooCommerceId: number;
  title: string;
  slug: string;
}

export interface WooExportImage {
  wooCommerceId: number;
  sourceUrl: string;
  alt: string;
  name: string;
}

export interface WooExportVariation {
  wooCommerceId: number;
  sku: string;
  name: string;
  attributes: Array<{ name: string; option: string }>;
  descriptionHtml?: string;
  price: number | null;
  regularPrice: number | null;
  salePrice: number | null;
  onSale: boolean;
  stockStatus: string;
  manageStock: boolean;
  stockQuantity: number | null;
  image: WooExportImage | null;
  legacyPermalink?: string;
}

export interface WooExportProduct {
  wooCommerceId: number;
  title: string;
  slug: string;
  sku: string;
  productType: string;
  status: string;
  featured: boolean;
  catalogVisibility: string;
  shortDescriptionHtml: string;
  descriptionHtml: string;
  images: WooExportImage[];
  price: number | null;
  regularPrice: number | null;
  salePrice: number | null;
  onSale: boolean;
  attributes: Array<{
    name: string;
    slug: string;
    visible: boolean;
    usedForVariations: boolean;
    options: string[];
  }>;
  variations: WooExportVariation[];
  stockStatus: string;
  manageStock: boolean;
  stockQuantity: number | null;
  weight: string;
  dimensions: { length: string; width: string; height: string };
  categories: Array<{ wooCommerceId: number; title: string; slug: string }>;
  brands: Array<{ wooCommerceId: number; title: string; slug: string }>;
  tags: string[];
  customerSpecificPricing?: string;
  legacyPermalink: string;
  seo: {
    metaTitle: string;
    metaDescription?: string;
    focusKeyword?: string;
  };
}

export interface WooCommerceExport {
  exportedAt: string;
  siteUrl: string;
  totals: {
    products: number;
    categories: number;
    brands: number;
    variations: number;
  };
  categories: WooExportCategory[];
  brands: WooExportBrand[];
  products: WooExportProduct[];
}
