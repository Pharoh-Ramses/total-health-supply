export type StockStatus = "instock" | "outofstock" | "onbackorder";

export type ProductListItem = {
  _id: string;
  title: string;
  slug: string;
  sku: string | null;
  price: number | null;
  regularPrice: number | null;
  onSale: boolean;
  stockStatus: StockStatus;
  productType?: string | null;
  imageUrl: string | null;
  imageAlt: string | null;
};

export type SolutionProductListItem = ProductListItem & {
  categoryIds?: string[];
};

export type ProductDetail = ProductListItem & {
  shortDescriptionHtml: string | null;
  descriptionHtml: string | null;
  productType: string;
  manageStock: boolean;
  stockQuantity: number | null;
  weight: string | null;
  tags: string[];
  categories: Array<{ _id: string; title: string; slug: string }>;
  brand: { _id: string; title: string } | null;
};

export type CategoryItem = {
  _id: string;
  title: string;
  slug: string;
  productCount: number;
};

export type SearchResult = ProductListItem & {
  _score?: number;
};
