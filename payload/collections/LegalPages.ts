import type { CollectionConfig } from "payload";

import { seoFields } from "../fields/shared";

export const LegalPages: CollectionConfig = {
  slug: "legal-pages",
  admin: {
    useAsTitle: "title",
    defaultColumns: ["title", "slug"],
  },
  fields: [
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
      name: "bodyHtml",
      type: "textarea",
      label: "Body HTML",
    },
    {
      name: "seo",
      type: "group",
      fields: seoFields,
    },
  ],
};
