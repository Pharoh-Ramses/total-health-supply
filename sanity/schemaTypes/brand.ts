import { defineField, defineType } from "sanity";
import { UsersIcon } from "@sanity/icons";

export const brand = defineType({
  name: "brand",
  title: "Brand",
  type: "document",
  icon: UsersIcon,
  fields: [
    defineField({
      name: "wooCommerceId",
      type: "number",
      title: "WooCommerce brand ID",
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
  ],
  preview: {
    select: {
      title: "title",
      subtitle: "slug.current",
    },
  },
});
