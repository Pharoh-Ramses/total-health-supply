import { defineField, defineType } from "sanity";

export const seo = defineType({
  name: "seo",
  title: "SEO",
  type: "object",
  fields: [
    defineField({ name: "metaTitle", type: "string", title: "Meta title" }),
    defineField({
      name: "metaDescription",
      type: "text",
      title: "Meta description",
      rows: 3,
    }),
    defineField({
      name: "focusKeyword",
      type: "string",
      title: "Focus keyword",
    }),
  ],
});
