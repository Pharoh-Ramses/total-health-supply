import { defineField, defineType } from "sanity";
import { TagIcon } from "@sanity/icons";

export const productCategory = defineType({
  name: "productCategory",
  title: "Product category",
  type: "document",
  icon: TagIcon,
  fields: [
    defineField({
      name: "wooCommerceId",
      type: "number",
      title: "WooCommerce category ID",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "title",
      type: "string",
      title: "Title",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "slug",
      type: "slug",
      title: "Slug",
      options: { source: "title", maxLength: 96 },
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "parent",
      type: "reference",
      title: "Parent category",
      to: [{ type: "productCategory" }],
    }),
    defineField({
      name: "description",
      type: "text",
      title: "Description",
      rows: 4,
    }),
  ],
  preview: {
    select: {
      title: "title",
      subtitle: "slug.current",
    },
  },
});
