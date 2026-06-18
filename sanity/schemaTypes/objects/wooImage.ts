import { defineField, defineType } from "sanity";
import { ImageIcon } from "@sanity/icons";

export const wooImage = defineType({
  name: "wooImage",
  title: "Product image",
  type: "object",
  icon: ImageIcon,
  fields: [
    defineField({
      name: "wooCommerceId",
      type: "number",
      title: "WooCommerce image ID",
    }),
    defineField({
      name: "image",
      type: "image",
      title: "Uploaded image",
      options: { hotspot: true },
    }),
    defineField({
      name: "sourceUrl",
      type: "url",
      title: "Source URL",
      description: "Original WooCommerce image URL used during import.",
    }),
    defineField({ name: "alt", type: "string", title: "Alt text" }),
    defineField({ name: "name", type: "string", title: "File name" }),
  ],
  preview: {
    select: {
      title: "name",
      subtitle: "alt",
      media: "image",
    },
    prepare({ title, subtitle, media }) {
      return {
        title: title || "Product image",
        subtitle: subtitle || "No alt text",
        media,
      };
    },
  },
});
