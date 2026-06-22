import type { CollectionConfig } from "payload";

import { anyone, authenticated } from "./access";

export const Media: CollectionConfig = {
  slug: "media",
  dbName: "payload_media",
  admin: {
    useAsTitle: "filename",
    group: "Content",
  },
  access: {
    read: anyone,
    create: authenticated,
    update: authenticated,
    delete: authenticated,
  },
  upload: {
    staticDir: "media",
    mimeTypes: ["image/*"],
  },
  fields: [
    {
      name: "alt",
      type: "text",
      label: "Alt text",
    },
    {
      name: "wooCommerceId",
      type: "number",
      label: "WooCommerce image ID",
      index: true,
    },
    {
      name: "sourceUrl",
      type: "text",
      label: "Original source URL",
      index: true,
    },
  ],
};
