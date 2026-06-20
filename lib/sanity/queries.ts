import { defineQuery } from "next-sanity";

const productFields = /* groq */ `
  _id,
  title,
  "slug": slug.current,
  sku,
  price,
  regularPrice,
  onSale,
  stockStatus,
  productType,
  "variationCount": count(variations),
  "minVariationPrice": math::min(variations[].price),
  "maxVariationPrice": math::max(variations[].price),
  "primaryAttributeName": attributes[usedForVariations == true][0].name,
  "imageUrl": coalesce(
    images[0].image.asset->url,
    images[0].sourceUrl
  ),
  "imageAlt": coalesce(images[0].alt, images[0].name, title)
`;

const variationFields = /* groq */ `
  wooCommerceId,
  sku,
  name,
  descriptionHtml,
  attributes[] {
    name,
    option
  },
  price,
  regularPrice,
  salePrice,
  onSale,
  stockStatus,
  manageStock,
  stockQuantity,
  "imageUrl": coalesce(
    image.image.asset->url,
    image.sourceUrl
  ),
  "imageAlt": coalesce(image.alt, image.name, name, sku)
`;

const productListProjection = /* groq */ `{${productFields}}`;

export const featuredProductsQuery = defineQuery(/* groq */ `
  *[_type == "product" && status == "publish" && featured == true && catalogVisibility in ["visible", "catalog", "search"]]
  | order(_updatedAt desc)[0...8]
  ${productListProjection}
`);

export const bestSellerFallbackQuery = defineQuery(/* groq */ `
  *[_type == "product" && status == "publish" && featured == true && catalogVisibility in ["visible", "catalog", "search"]]
  | order(_updatedAt desc)[0...8]
  ${productListProjection}
`);

export const brandsCountQuery = defineQuery(/* groq */ `
  count(*[_type == "brand"])
`);

export const homepageQuery = defineQuery(/* groq */ `
  *[_type == "homepage" && _id == "homepage"][0] {
    heroHeadline,
    heroDescription,
    heroPromo {
      enabled,
      eyebrow,
      headline,
      description,
      ctaLabel,
      ctaHref,
      "imageUrl": coalesce(
        image.asset->url,
        product->images[0].image.asset->url,
        product->images[0].sourceUrl
      ),
      "imageAlt": coalesce(
        image.alt,
        product->images[0].alt,
        product->title,
        headline
      ),
      "product": product->{${productFields}}
    },
    industrySegments[] {
      title,
      iconKey
    },
    trustHeadline,
    "trustImageUrl": trustImage.asset->url,
    "trustImageAlt": coalesce(trustImage.alt, "Total Health Supply warehouse"),
    trustStats[] {
      value,
      label,
      useLiveProductCount,
      useLiveBrandCount
    },
    "bestSellers": bestSellers[]->{${productFields}},
    testimonialsHeadline,
    testimonials[] {
      quote,
      author,
      role,
      organization
    },
    partnersHeadline,
    partners[] {
      name,
      "logoUrl": logo.asset->url,
      url
    }
  }
`);

export const productsPageQuery = defineQuery(/* groq */ `
  *[_type == "product" && status == "publish" && catalogVisibility in ["visible", "catalog", "search"]]
  | order(title asc)[$start...$end]
  ${productListProjection}
`);

export const productsCountQuery = defineQuery(/* groq */ `
  count(*[_type == "product" && status == "publish" && catalogVisibility in ["visible", "catalog", "search"]])
`);

export const productBySlugQuery = defineQuery(/* groq */ `
  *[_type == "product" && slug.current == $slug && status == "publish"][0] {
    _id,
    title,
    "slug": slug.current,
    sku,
    price,
    regularPrice,
    onSale,
    stockStatus,
    productType,
    manageStock,
    stockQuantity,
    weight,
    shortDescriptionHtml,
    descriptionHtml,
    tags,
    "variationCount": count(variations),
    "minVariationPrice": math::min(variations[].price),
    "maxVariationPrice": math::max(variations[].price),
    "primaryAttributeName": attributes[usedForVariations == true][0].name,
    attributes[] {
      name,
      slug,
      visible,
      usedForVariations,
      options
    },
    variations[] {
      ${variationFields}
    },
    "imageUrl": coalesce(
      images[0].image.asset->url,
      images[0].sourceUrl
    ),
    "imageAlt": coalesce(images[0].alt, images[0].name, title),
    "categories": categories[]->{
      _id,
      title,
      "slug": slug.current
    },
    "brand": brand->{ _id, title }
  }
`);

export const categoriesQuery = defineQuery(/* groq */ `
  *[_type == "productCategory" && defined(slug.current)]
  | order(title asc) {
    _id,
    title,
    "slug": slug.current,
    "productCount": count(*[
      _type == "product" &&
      status == "publish" &&
      catalogVisibility in ["visible", "catalog", "search"] &&
      ^._id in categories[]._ref
    ])
  }[productCount > 0]
`);

export const brandsQuery = defineQuery(/* groq */ `
  *[_type == "brand" && defined(slug.current)]
  | order(title asc) {
    _id,
    title,
    "slug": slug.current,
    "productCount": count(*[
      _type == "product" &&
      status == "publish" &&
      catalogVisibility in ["visible", "catalog", "search"] &&
      brand._ref == ^._id
    ])
  }[productCount > 0]
`);

export const categoryIdsBySlugsQuery = defineQuery(/* groq */ `
  *[_type == "productCategory" && slug.current in $slugs]{ _id }
`);

export const brandIdsBySlugsQuery = defineQuery(/* groq */ `
  *[_type == "brand" && slug.current in $slugs]{ _id }
`);

export const productsByCategoryQuery = defineQuery(/* groq */ `
  *[
    _type == "product" &&
    status == "publish" &&
    catalogVisibility in ["visible", "catalog", "search"] &&
    $categoryId in categories[]._ref
  ]
  | order(title asc)[$start...$end]
  ${productListProjection}
`);

export const categoryBySlugQuery = defineQuery(/* groq */ `
  *[_type == "productCategory" && slug.current == $slug][0] {
    _id,
    title,
    "slug": slug.current,
    description
  }
`);

export const categoryProductCountQuery = defineQuery(/* groq */ `
  count(*[
    _type == "product" &&
    status == "publish" &&
    catalogVisibility in ["visible", "catalog", "search"] &&
    $categoryId in categories[]._ref
  ])
`);

/** Optimized prefix search — uses GROQ match with score for 68k catalog */
export const searchProductsQuery = defineQuery(/* groq */ `
  *[
    _type == "product" &&
    status == "publish" &&
    catalogVisibility in ["visible", "catalog", "search"] &&
    (
      title match $term ||
      sku match $term ||
      $exactSku == sku
    )
  ]
  | score(
      boost(title match $term, 3),
      boost(sku match $term, 5),
      boost($exactSku == sku, 10)
    )
  | order(_score desc)
  [0...$limit]
  ${productListProjection}
`);

export const searchProductsByTagQuery = defineQuery(/* groq */ `
  *[
    _type == "product" &&
    status == "publish" &&
    catalogVisibility in ["visible", "catalog", "search"] &&
    $tag in tags
  ]
  | order(title asc)[0...$limit]
  ${productListProjection}
`);

export const productsByCategoryIdsQuery = defineQuery(/* groq */ `
  *[
    _type == "product" &&
    status == "publish" &&
    catalogVisibility in ["visible", "catalog", "search"] &&
    count(categories[@._ref in $categoryIds]) > 0
  ]
  | order(title asc)[0...48]
  {
    ${productFields},
    "categoryIds": categories[]._ref
  }
`);

export const legalPageBySlugQuery = defineQuery(/* groq */ `
  *[_type == "legalPage" && slug.current == $slug][0] {
    title,
    "slug": slug.current,
    bodyHtml,
    "seoTitle": seo.metaTitle,
    "seoDescription": seo.metaDescription
  }
`);

export const practiceSolutionSlugsQuery = defineQuery(/* groq */ `
  *[_type == "practiceSolution" && defined(slug.current)].slug.current
`);

export const practiceSolutionBySlugQuery = defineQuery(/* groq */ `
  *[_type == "practiceSolution" && slug.current == $slug][0] {
    title,
    "slug": slug.current,
    eyebrow,
    headline,
    description,
    benefitsHeadline,
    benefits[] {
      title,
      description
    },
    productsHeadline,
    "heroImageUrl": heroImage.asset->url,
    "heroImageAlt": coalesce(heroImage.alt, title),
    productCollections[] {
      _key,
      title,
      "categoryId": category._ref,
      "categorySlug": category->slug.current,
      "products": products[]->{
        ${productFields},
        "categoryIds": categories[]._ref
      }
    },
    "featuredProducts": featuredProducts[]->{
      ${productFields},
      "categoryIds": categories[]._ref
    },
    testimonialsHeadline,
    testimonials[] {
      quote,
      author,
      role,
      organization
    },
    "seoTitle": seo.title,
    "seoDescription": seo.description
  }
`);

export const practiceSolutionNavQuery = defineQuery(/* groq */ `
  *[_type == "practiceSolution" && defined(slug.current)]
  | order(sortOrder asc, title asc) {
    title,
    "slug": slug.current
  }
`);
