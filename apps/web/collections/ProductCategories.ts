import type { CollectionConfig } from "payload";

import { anyone, authenticated } from "./access";

export const ProductCategories: CollectionConfig = {
  slug: "product-categories",
  dbName: "payload_product_categories",
  labels: {
    singular: "Product category",
    plural: "Product categories",
  },
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "slug", "parent", "wooCommerceId"],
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
      label: "WooCommerce category ID",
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
      name: "parent",
      type: "relationship",
      relationTo: "product-categories",
      label: "Parent category",
    },
    {
      name: "description",
      type: "textarea",
      admin: { rows: 4 },
    },
  ],
};
