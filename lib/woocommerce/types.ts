export interface WooTerm {
  id: number;
  name: string;
  slug: string;
}

export interface WooImage {
  id: number;
  src: string;
  name: string;
  alt: string;
}

export interface WooDimensions {
  length: string;
  width: string;
  height: string;
}

export interface WooAttribute {
  id: number;
  name: string;
  slug: string;
  position: number;
  visible: boolean;
  variation: boolean;
  options: string[];
}

export interface WooVariationAttribute {
  id: number;
  name: string;
  slug: string;
  option: string;
}

export interface WooMetaData {
  id: number;
  key: string;
  value: unknown;
}

export interface WooProduct {
  id: number;
  name: string;
  slug: string;
  permalink: string;
  type: "simple" | "variable" | "grouped" | "external";
  status: "publish" | "draft" | "pending" | "private";
  featured: boolean;
  catalog_visibility: "visible" | "catalog" | "search" | "hidden";
  description: string;
  short_description: string;
  sku: string;
  price: string;
  regular_price: string;
  sale_price: string;
  on_sale: boolean;
  manage_stock: boolean;
  stock_quantity: number | null;
  stock_status: "instock" | "outofstock" | "onbackorder";
  weight: string;
  dimensions: WooDimensions;
  categories: WooTerm[];
  brands: WooTerm[];
  tags: WooTerm[];
  images: WooImage[];
  attributes: WooAttribute[];
  variations: number[];
  meta_data: WooMetaData[];
}

export interface WooVariation {
  id: number;
  parent_id: number;
  name: string;
  sku: string;
  price: string;
  regular_price: string;
  sale_price: string;
  on_sale: boolean;
  manage_stock: boolean;
  stock_quantity: number | null;
  stock_status: "instock" | "outofstock" | "onbackorder";
  attributes: WooVariationAttribute[];
  image: WooImage | null;
}

export interface WooCategory extends WooTerm {
  parent: number;
  description: string;
}
