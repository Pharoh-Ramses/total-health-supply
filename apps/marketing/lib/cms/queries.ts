import { defineQuery } from "next-sanity";

const linkProjection = `{
  label,
  destination,
  shopPath,
  href,
  email,
  phone,
  page->{ _id, _type, title, "slug": slug.current }
}`;

const imageProjection = `{
  alt,
  crop,
  hotspot,
  asset->{ _id }
}`;

const sectionProjection = `{
  _key,
  _type,
  _type == "hero" => {
    eyebrow,
    heading,
    summary,
    image ${imageProjection},
    primaryLink ${linkProjection},
    secondaryLink ${linkProjection},
    promotionId
  },
  _type == "practiceDirectory" => {
    heading,
    mode,
    "practices": array::compact(practices[]->{ _id, title, "slug": slug.current, directoryLabel, directoryOrder })
  },
  _type == "benefits" => {
    heading,
    variant,
    items[]{
      _key,
      title,
      text,
      value,
      countSource,
      link ${linkProjection}
    }
  },
  _type == "imageText" => {
    heading,
    body,
    image ${imageProjection},
    alignment,
    link ${linkProjection}
  },
  _type == "orderingSteps" => {
    heading,
    steps[]{ _key, title, text, link ${linkProjection} }
  },
  _type == "promotionReference" => { heading, promotionIds },
  _type == "productCollection" => { heading, mode, productIds, categorySlug },
  _type == "workflowKit" => {
    heading,
    kits[]{ _key, title, description, productIds, link ${linkProjection} }
  },
  _type == "testimonials" => {
    heading,
    "items": array::compact(items[]->{ _id, quote, author, role, organization })
  },
  _type == "partners" => {
    heading,
    "items": array::compact(items[]->{ _id, name, url, logo ${imageProjection} })
  },
  _type == "faq" => {
    heading,
    items[]{ _key, question, answer }
  },
  _type == "quoteCta" => { heading, text, link ${linkProjection} },
  _type == "intakeForm" => {
    formKind,
    eyebrow,
    heading,
    intro,
    highlights,
    layout,
    campaign,
    practiceContext,
    productContext
  },
  _type == "richText" => { heading, body }
}`;

const pageFilter = `($path == "/" && _id == "homePage") || ($path != "/" && slug.current == $slug && _type in ["practicePage","landingPage","policyPage"])`;

export const PAGE_BY_PATH_QUERY = defineQuery(`{
  "count": count(*[${pageFilter}]),
  "page": *[${pageFilter}][0]{
    _id,
    _type,
    title,
    "slug": slug.current,
    directoryLabel,
    directoryOrder,
    effectiveDate,
    seo,
    sections[] ${sectionProjection}
  }
}`);

export const PUBLISHED_INDEX_QUERY = defineQuery(`{
  "settings": *[_id == "siteSettings"][0]{
    brandName,
    defaultTitle,
    defaultDescription,
    announcementEnabled,
    announcementText,
    announcementLabel,
    announcementHref,
    contactEmail,
    contactPhone
  },
  "home": *[_id == "homePage"][0]{
    _id,
    title,
    "noIndex": seo.noIndex,
    _updatedAt
  },
  "pages": *[_type in ["practicePage","landingPage","policyPage"] && defined(slug.current)] | order(directoryOrder asc, title asc) {
    _id,
    _type,
    title,
    "slug": slug.current,
    directoryLabel,
    directoryOrder,
    "noIndex": seo.noIndex,
    "heroImage": sections[_type == "hero"][0].image ${imageProjection},
    _updatedAt
  }
}`);
