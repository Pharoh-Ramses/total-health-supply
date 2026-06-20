import type { CollectionConfig } from "payload";

import {
  productVariationFields,
  seoFields,
  wooImageFields,
} from "../fields/shared";

export const Products: CollectionConfig = {
  slug: "products",
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "sku", "productType", "status"],
  },
  fields: [
    {
      name: "wooCommerceId",
      type: "number",
      required: true,
      unique: true,
      index: true,
      admin: { position: "sidebar" },
    },
    {
      name: "title",
      type: "text",
      required: true,
    },
    {
      name: "slug",
      type: "text",
      required: true,
      unique: true,
      index: true,
    },
    {
      name: "sku",
      type: "text",
      index: true,
    },
    {
      name: "productType",
      type: "select",
      required: true,
      defaultValue: "simple",
      options: [
        { label: "Simple", value: "simple" },
        { label: "Variable", value: "variable" },
        { label: "Grouped", value: "grouped" },
        { label: "External", value: "external" },
      ],
    },
    {
      name: "status",
      type: "select",
      required: true,
      defaultValue: "publish",
      options: [
        { label: "Published", value: "publish" },
        { label: "Draft", value: "draft" },
        { label: "Pending", value: "pending" },
        { label: "Private", value: "private" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "featured",
      type: "checkbox",
      defaultValue: false,
      admin: { position: "sidebar" },
    },
    {
      name: "catalogVisibility",
      type: "select",
      defaultValue: "visible",
      options: [
        { label: "Visible", value: "visible" },
        { label: "Catalog", value: "catalog" },
        { label: "Search", value: "search" },
        { label: "Hidden", value: "hidden" },
      ],
      admin: { position: "sidebar" },
    },
    {
      name: "shortDescriptionHtml",
      type: "textarea",
      label: "Short description",
    },
    {
      name: "descriptionHtml",
      type: "textarea",
      label: "Description",
    },
    {
      name: "images",
      type: "array",
      fields: wooImageFields,
    },
    {
      name: "price",
      type: "number",
    },
    {
      name: "regularPrice",
      type: "number",
    },
    {
      name: "salePrice",
      type: "number",
    },
    {
      name: "onSale",
      type: "checkbox",
      defaultValue: false,
    },
    {
      name: "sortPrice",
      type: "number",
      admin: {
        description: "Used for catalog sorting (price or minimum variation price).",
        readOnly: true,
      },
      index: true,
    },
    {
      name: "variations",
      type: "array",
      admin: {
        condition: (data) => data?.productType === "variable",
      },
      fields: productVariationFields,
    },
    {
      name: "attributes",
      type: "array",
      fields: [
        { name: "name", type: "text", required: true },
        { name: "slug", type: "text" },
        { name: "visible", type: "checkbox", defaultValue: true },
        { name: "usedForVariations", type: "checkbox", defaultValue: false },
        {
          name: "options",
          type: "array",
          fields: [{ name: "value", type: "text" }],
        },
      ],
    },
    {
      name: "stockStatus",
      type: "select",
      defaultValue: "instock",
      options: [
        { label: "In stock", value: "instock" },
        { label: "Out of stock", value: "outofstock" },
        { label: "On backorder", value: "onbackorder" },
      ],
      index: true,
    },
    {
      name: "manageStock",
      type: "checkbox",
      defaultValue: false,
    },
    {
      name: "stockQuantity",
      type: "number",
    },
    {
      name: "weight",
      type: "text",
    },
    {
      name: "dimensions",
      type: "group",
      fields: [
        { name: "length", type: "text" },
        { name: "width", type: "text" },
        { name: "height", type: "text" },
      ],
    },
    {
      name: "categories",
      type: "relationship",
      relationTo: "product-categories",
      hasMany: true,
    },
    {
      name: "brand",
      type: "relationship",
      relationTo: "brands",
    },
    {
      name: "tags",
      type: "array",
      fields: [{ name: "tag", type: "text" }],
    },
    {
      name: "customerSpecificPricing",
      type: "text",
    },
    {
      name: "legacyPermalink",
      type: "text",
    },
    {
      name: "seo",
      type: "group",
      fields: seoFields,
    },
    {
      name: "importedAt",
      type: "date",
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "lastSyncedAt",
      type: "date",
      admin: { readOnly: true, position: "sidebar" },
    },
    {
      name: "mergedWooCommerceIds",
      type: "array",
      fields: [{ name: "id", type: "number" }],
      admin: { readOnly: true },
    },
  ],
  hooks: {
    beforeChange: [
      ({ data }) => {
        if (!data) return data;

        const variationPrices = (data.variations ?? [])
          .map((variation: { price?: number | null }) => variation.price)
          .filter((price: number | null | undefined): price is number => price != null);

        const minVariationPrice =
          variationPrices.length > 0 ? Math.min(...variationPrices) : null;

        data.sortPrice = data.price ?? minVariationPrice ?? null;

        if (data.attributes) {
          data.attributes = data.attributes.map(
            (attribute: {
              options?: Array<string | { value?: string | null }>;
            }) => ({
              ...attribute,
              options: (attribute.options ?? []).map((option) =>
                typeof option === "string" ? { value: option } : option,
              ),
            }),
          );
        }

        if (data.tags) {
          data.tags = data.tags.map((tag: string | { tag?: string | null }) =>
            typeof tag === "string" ? { tag } : tag,
          );
        }

        return data;
      },
    ],
  },
};
