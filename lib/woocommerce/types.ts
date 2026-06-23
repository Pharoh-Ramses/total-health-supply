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

export interface WooAddress {
  first_name?: string;
  last_name?: string;
  company?: string;
  address_1?: string;
  address_2?: string;
  city?: string;
  state?: string;
  postcode?: string;
  country?: string;
  email?: string;
  phone?: string;
  [key: string]: unknown;
}

export interface WooCustomer {
  id: number;
  date_created?: string | null;
  date_created_gmt?: string | null;
  date_modified?: string | null;
  date_modified_gmt?: string | null;
  email: string;
  first_name?: string;
  last_name?: string;
  role?: string;
  username?: string;
  billing?: WooAddress;
  shipping?: WooAddress;
  is_paying_customer?: boolean;
  avatar_url?: string;
  meta_data?: WooMetaData[];
  orders_count?: number;
  total_spent?: string;
  [key: string]: unknown;
}

export interface WooOrderLineItem {
  id: number;
  name: string;
  product_id: number;
  variation_id: number;
  quantity: number;
  tax_class?: string;
  subtotal?: string;
  subtotal_tax?: string;
  total?: string;
  total_tax?: string;
  taxes?: unknown[];
  meta_data?: WooMetaData[];
  sku?: string;
  price?: number | string;
  image?: { id?: number | string; src?: string } | null;
  parent_name?: string | null;
  [key: string]: unknown;
}

export interface WooOrderTaxLine {
  id: number;
  rate_code?: string;
  rate_id?: number;
  label?: string;
  compound?: boolean;
  tax_total?: string;
  shipping_tax_total?: string;
  meta_data?: WooMetaData[];
  [key: string]: unknown;
}

export interface WooOrderShippingLine {
  id: number;
  method_title?: string;
  method_id?: string;
  instance_id?: string;
  total?: string;
  total_tax?: string;
  taxes?: unknown[];
  meta_data?: WooMetaData[];
  [key: string]: unknown;
}

export interface WooOrderFeeLine {
  id: number;
  name?: string;
  tax_class?: string;
  tax_status?: string;
  total?: string;
  total_tax?: string;
  taxes?: unknown[];
  meta_data?: WooMetaData[];
  [key: string]: unknown;
}

export interface WooOrderCouponLine {
  id: number;
  code?: string;
  discount?: string;
  discount_tax?: string;
  meta_data?: WooMetaData[];
  [key: string]: unknown;
}

export interface WooOrderRefund {
  id: number;
  reason?: string;
  total?: string;
  [key: string]: unknown;
}

export interface WooOrder {
  id: number;
  parent_id?: number;
  number?: string;
  order_key?: string;
  created_via?: string;
  version?: string;
  status: string;
  currency?: string;
  date_created?: string | null;
  date_created_gmt?: string | null;
  date_modified?: string | null;
  date_modified_gmt?: string | null;
  discount_total?: string;
  discount_tax?: string;
  shipping_total?: string;
  shipping_tax?: string;
  cart_tax?: string;
  total?: string;
  total_tax?: string;
  prices_include_tax?: boolean;
  customer_id?: number;
  customer_ip_address?: string;
  customer_user_agent?: string;
  customer_note?: string;
  billing?: WooAddress;
  shipping?: WooAddress;
  payment_method?: string;
  payment_method_title?: string;
  transaction_id?: string;
  date_paid?: string | null;
  date_paid_gmt?: string | null;
  date_completed?: string | null;
  date_completed_gmt?: string | null;
  cart_hash?: string;
  meta_data?: WooMetaData[];
  line_items?: WooOrderLineItem[];
  tax_lines?: WooOrderTaxLine[];
  shipping_lines?: WooOrderShippingLine[];
  fee_lines?: WooOrderFeeLine[];
  coupon_lines?: WooOrderCouponLine[];
  refunds?: WooOrderRefund[];
  [key: string]: unknown;
}

export interface WooMembershipPlan {
  id: number;
  name?: string;
  slug?: string;
  status?: string;
  access_method?: string;
  meta_data?: WooMetaData[];
  [key: string]: unknown;
}

export interface WooMembership {
  id: number;
  customer_id?: number;
  user_id?: number;
  plan_id?: number;
  plan?: { id?: number; name?: string; slug?: string };
  plan_name?: string;
  status?: string;
  order_id?: number | null;
  product_id?: number | null;
  date_created?: string | null;
  date_created_gmt?: string | null;
  date_modified?: string | null;
  date_modified_gmt?: string | null;
  start_date?: string | null;
  end_date?: string | null;
  paused_date?: string | null;
  cancelled_date?: string | null;
  meta_data?: WooMetaData[];
  [key: string]: unknown;
}
