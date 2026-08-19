import type { CollectionConfig } from "payload";

import { anyone, authenticated } from "./access";

export const Brands: CollectionConfig = {
  slug: "brands",
  dbName: "payload_brands",
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "slug", "wooCommerceId"],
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
      label: "WooCommerce brand ID",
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
  ],
};
