import type { CollectionConfig, Field } from "payload";

import { anyone, authenticated } from "./access";

const stockStatusOptions = [
  { label: "In stock", value: "instock" },
  { label: "Out of stock", value: "outofstock" },
  { label: "On backorder", value: "onbackorder" },
];

const productImageFields: Field[] = [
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

export const Products: CollectionConfig = {
  slug: "products",
  dbName: "payload_products",
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "sku", "price", "stockStatus", "status"],
    group: "Catalog",
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  fields: [
    {
      name: "wooCommerceId",
      type: "number",
      label: "WooCommerce product ID",
      unique: true,
      index: true,
      required: true,
    },
    {
      name: "title",
      type: "text",
      required: true,
      index: true,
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
      label: "SKU",
      index: true,
    },
    {
      name: "productType",
      type: "select",
      label: "Product type",
      defaultValue: "simple",
      required: true,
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
      defaultValue: "publish",
      required: true,
      index: true,
      options: [
        { label: "Published", value: "publish" },
        { label: "Draft", value: "draft" },
        { label: "Pending", value: "pending" },
        { label: "Private", value: "private" },
      ],
    },
    {
      name: "featured",
      type: "checkbox",
      defaultValue: false,
      index: true,
    },
    {
      name: "catalogVisibility",
      type: "select",
      label: "Catalog visibility",
      defaultValue: "visible",
      index: true,
      options: [
        { label: "Visible", value: "visible" },
        { label: "Catalog", value: "catalog" },
        { label: "Search", value: "search" },
        { label: "Hidden", value: "hidden" },
      ],
    },
    {
      name: "shortDescriptionHtml",
      type: "textarea",
      label: "Short description HTML",
      admin: { rows: 5 },
    },
    {
      name: "descriptionHtml",
      type: "textarea",
      label: "Description HTML",
      admin: { rows: 12 },
    },
    {
      name: "images",
      type: "array",
      fields: productImageFields,
    },
    {
      name: "price",
      type: "number",
      label: "Price",
    },
    {
      name: "regularPrice",
      type: "number",
      label: "Regular price",
    },
    {
      name: "salePrice",
      type: "number",
      label: "Sale price",
    },
    {
      name: "onSale",
      type: "checkbox",
      label: "On sale",
      defaultValue: false,
    },
    {
      name: "variations",
      type: "array",
      fields: [
        {
          name: "wooCommerceId",
          type: "number",
          label: "WooCommerce variation ID",
          required: true,
        },
        { name: "sku", type: "text", label: "SKU" },
        { name: "name", type: "text" },
        {
          name: "descriptionHtml",
          type: "textarea",
          label: "Description HTML",
          admin: { rows: 4 },
        },
        {
          name: "attributes",
          type: "array",
          fields: [
            { name: "name", type: "text" },
            { name: "option", type: "text" },
          ],
        },
        { name: "price", type: "number" },
        { name: "regularPrice", type: "number", label: "Regular price" },
        { name: "salePrice", type: "number", label: "Sale price" },
        {
          name: "onSale",
          type: "checkbox",
          label: "On sale",
          defaultValue: false,
        },
        {
          name: "stockStatus",
          type: "select",
          label: "Stock status",
          defaultValue: "instock",
          options: stockStatusOptions,
        },
        {
          name: "manageStock",
          type: "checkbox",
          label: "Manage stock",
          defaultValue: false,
        },
        { name: "stockQuantity", type: "number", label: "Stock quantity" },
        {
          name: "image",
          type: "group",
          label: "Variation image",
          fields: productImageFields,
        },
        {
          name: "legacyPermalink",
          type: "text",
          label: "Legacy permalink",
        },
      ],
    },
    {
      name: "attributes",
      type: "array",
      fields: [
        { name: "name", type: "text" },
        { name: "slug", type: "text" },
        {
          name: "visible",
          type: "checkbox",
          label: "Visible on product page",
          defaultValue: true,
        },
        {
          name: "usedForVariations",
          type: "checkbox",
          label: "Used for variations",
          defaultValue: false,
        },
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
      label: "Stock status",
      defaultValue: "instock",
      index: true,
      options: stockStatusOptions,
    },
    {
      name: "manageStock",
      type: "checkbox",
      label: "Manage stock",
      defaultValue: false,
    },
    {
      name: "stockQuantity",
      type: "number",
      label: "Stock quantity",
    },
    { name: "weight", type: "text" },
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
      index: true,
    },
    {
      name: "brand",
      type: "relationship",
      relationTo: "brands",
      index: true,
    },
    {
      name: "tags",
      type: "array",
      fields: [{ name: "value", type: "text" }],
    },
    {
      name: "customerSpecificPricing",
      type: "text",
      label: "Customer-specific pricing",
    },
    {
      name: "legacyPermalink",
      type: "text",
      label: "Legacy permalink",
    },
    {
      name: "seo",
      type: "group",
      label: "SEO",
      fields: [
        { name: "metaTitle", type: "text", label: "Meta title" },
        {
          name: "metaDescription",
          type: "textarea",
          label: "Meta description",
          admin: { rows: 3 },
        },
        { name: "focusKeyword", type: "text", label: "Focus keyword" },
      ],
    },
    {
      name: "importedAt",
      type: "date",
      label: "Imported at",
      admin: {
        readOnly: true,
      },
    },
    {
      name: "lastSyncedAt",
      type: "date",
      label: "Last synced at",
      admin: {
        readOnly: true,
      },
    },
    {
      name: "mergedWooCommerceIds",
      type: "array",
      label: "Merged WooCommerce IDs",
      fields: [{ name: "value", type: "number" }],
      admin: {
        readOnly: true,
      },
    },
  ],
};
