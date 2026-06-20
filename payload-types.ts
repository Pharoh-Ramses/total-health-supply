export interface Media {
  id: number;
  alt?: string | null;
  url?: string | null;
  filename?: string | null;
  mimeType?: string | null;
  width?: number | null;
  height?: number | null;
  updatedAt: string;
  createdAt: string;
}

export interface Product {
  id: number;
  wooCommerceId: number;
  title: string;
  slug: string;
  sku?: string | null;
  productType: "simple" | "variable" | "grouped" | "external";
  status: "publish" | "draft" | "pending" | "private";
  featured?: boolean | null;
  catalogVisibility?: "visible" | "catalog" | "search" | "hidden" | null;
  shortDescriptionHtml?: string | null;
  descriptionHtml?: string | null;
  images?: Array<{
    wooCommerceId?: number | null;
    image?: number | Media | null;
    sourceUrl?: string | null;
    alt?: string | null;
    name?: string | null;
  }> | null;
  price?: number | null;
  regularPrice?: number | null;
  salePrice?: number | null;
  onSale?: boolean | null;
  sortPrice?: number | null;
  variations?: Array<{
    wooCommerceId?: number | null;
    sku?: string | null;
    name?: string | null;
    descriptionHtml?: string | null;
    attributes?: Array<{ name: string; option: string }> | null;
    price?: number | null;
    regularPrice?: number | null;
    salePrice?: number | null;
    onSale?: boolean | null;
    stockStatus?: "instock" | "outofstock" | "onbackorder" | null;
    manageStock?: boolean | null;
    stockQuantity?: number | null;
    image?: {
      wooCommerceId?: number | null;
      image?: number | Media | null;
      sourceUrl?: string | null;
      alt?: string | null;
      name?: string | null;
    } | null;
    legacyPermalink?: string | null;
  }> | null;
  attributes?: Array<{
    name: string;
    slug?: string | null;
    visible?: boolean | null;
    usedForVariations?: boolean | null;
    options?: Array<{ value?: string | null }> | null;
  }> | null;
  stockStatus?: "instock" | "outofstock" | "onbackorder" | null;
  manageStock?: boolean | null;
  stockQuantity?: number | null;
  weight?: string | null;
  dimensions?: {
    length?: string | null;
    width?: string | null;
    height?: string | null;
  } | null;
  categories?: Array<number | ProductCategory> | null;
  brand?: number | Brand | null;
  tags?: Array<{ tag?: string | null }> | null;
  customerSpecificPricing?: string | null;
  legacyPermalink?: string | null;
  seo?: {
    metaTitle?: string | null;
    metaDescription?: string | null;
    focusKeyword?: string | null;
  } | null;
  importedAt?: string | null;
  lastSyncedAt?: string | null;
  mergedWooCommerceIds?: Array<{ id?: number | null }> | null;
  updatedAt: string;
  createdAt: string;
}

export interface ProductCategory {
  id: number;
  wooCommerceId: number;
  title: string;
  slug: string;
  parent?: number | ProductCategory | null;
  description?: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface Brand {
  id: number;
  wooCommerceId: number;
  title: string;
  slug: string;
  updatedAt: string;
  createdAt: string;
}

export interface LegalPage {
  id: number;
  title: string;
  slug: string;
  bodyHtml?: string | null;
  seo?: {
    metaTitle?: string | null;
    metaDescription?: string | null;
    focusKeyword?: string | null;
  } | null;
  updatedAt: string;
  createdAt: string;
}

export interface PracticeSolution {
  id: number;
  title: string;
  slug: string;
  eyebrow?: string | null;
  headline: string;
  description?: string | null;
  heroImage?: number | Media | null;
  benefitsHeadline?: string | null;
  benefits?: Array<{
    title: string;
    description?: string | null;
  }> | null;
  productsHeadline?: string | null;
  productCollections?: Array<{
    title: string;
    category?: number | ProductCategory | null;
    products?: Array<number | Product> | null;
  }> | null;
  featuredProducts?: Array<number | Product> | null;
  testimonialsHeadline?: string | null;
  testimonials?: Array<{
    quote: string;
    author: string;
    role?: string | null;
    organization?: string | null;
  }> | null;
  seo?: {
    metaTitle?: string | null;
    metaDescription?: string | null;
    focusKeyword?: string | null;
  } | null;
  legacyPermalink?: string | null;
  sortOrder?: number | null;
  updatedAt: string;
  createdAt: string;
}

export interface Homepage {
  id: number;
  heroHeadline?: string | null;
  heroDescription?: string | null;
  heroPromo?: {
    enabled?: boolean | null;
    eyebrow?: string | null;
    headline?: string | null;
    description?: string | null;
    ctaLabel?: string | null;
    ctaHref?: string | null;
    product?: number | Product | null;
    image?: number | Media | null;
  } | null;
  industrySegments?: Array<{
    title: string;
    iconKey:
      | "surgery"
      | "home"
      | "urgent"
      | "medical-group"
      | "nursing"
      | "hospice";
  }> | null;
  trustHeadline?: string | null;
  trustImage?: number | Media | null;
  trustStats?: Array<{
    value: string;
    label: string;
    useLiveProductCount?: boolean | null;
    useLiveBrandCount?: boolean | null;
  }> | null;
  bestSellers?: Array<number | Product> | null;
  testimonialsHeadline?: string | null;
  testimonials?: Array<{
    quote: string;
    author: string;
    role?: string | null;
    organization?: string | null;
  }> | null;
  partnersHeadline?: string | null;
  partners?: Array<{
    name: string;
    logo?: number | Media | null;
    url?: string | null;
  }> | null;
  updatedAt: string;
  createdAt: string;
}

export interface Config {
  collections: {
    users: unknown;
    media: Media;
    brands: Brand;
    "product-categories": ProductCategory;
    products: Product;
    "legal-pages": LegalPage;
    "practice-solutions": PracticeSolution;
  };
  globals: {
    homepage: Homepage;
  };
}
