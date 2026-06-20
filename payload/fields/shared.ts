import type { Field } from "payload";

export const seoFields: Field[] = [
  {
    name: "metaTitle",
    type: "text",
    label: "Meta title",
  },
  {
    name: "metaDescription",
    type: "textarea",
    label: "Meta description",
  },
  {
    name: "focusKeyword",
    type: "text",
    label: "Focus keyword",
  },
];

export const wooImageFields: Field[] = [
  {
    name: "wooCommerceId",
    type: "number",
    label: "WooCommerce image ID",
  },
  {
    name: "image",
    type: "upload",
    relationTo: "media",
    label: "Uploaded image",
  },
  {
    name: "sourceUrl",
    type: "text",
    label: "Source URL",
  },
  {
    name: "alt",
    type: "text",
    label: "Alt text",
  },
  {
    name: "name",
    type: "text",
    label: "File name",
  },
];

export const testimonialFields: Field[] = [
  { name: "quote", type: "textarea", required: true },
  { name: "author", type: "text", required: true },
  { name: "role", type: "text" },
  { name: "organization", type: "text" },
];

export const productVariationFields: Field[] = [
  { name: "wooCommerceId", type: "number", label: "WooCommerce variation ID" },
  { name: "sku", type: "text" },
  { name: "name", type: "text" },
  {
    name: "descriptionHtml",
    type: "textarea",
    label: "Description",
  },
  {
    name: "attributes",
    type: "array",
    fields: [
      { name: "name", type: "text", required: true },
      { name: "option", type: "text", required: true },
    ],
  },
  { name: "price", type: "number" },
  { name: "regularPrice", type: "number" },
  { name: "salePrice", type: "number" },
  { name: "onSale", type: "checkbox", defaultValue: false },
  {
    name: "stockStatus",
    type: "select",
    options: [
      { label: "In stock", value: "instock" },
      { label: "Out of stock", value: "outofstock" },
      { label: "On backorder", value: "onbackorder" },
    ],
    defaultValue: "instock",
  },
  { name: "manageStock", type: "checkbox", defaultValue: false },
  { name: "stockQuantity", type: "number" },
  {
    name: "image",
    type: "group",
    fields: wooImageFields,
  },
  { name: "legacyPermalink", type: "text" },
];

export const publishedProductFilter = {
  status: { equals: "publish" },
  catalogVisibility: { in: ["visible", "catalog", "search"] },
} as const;
