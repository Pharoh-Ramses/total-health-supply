import { defineArrayMember, defineField, defineType } from "sanity";

export const productAttribute = defineType({
  name: "productAttribute",
  title: "Product attribute",
  type: "object",
  fields: [
    defineField({ name: "name", type: "string", title: "Name" }),
    defineField({ name: "slug", type: "string", title: "Slug" }),
    defineField({
      name: "visible",
      type: "boolean",
      title: "Visible on product page",
      initialValue: true,
    }),
    defineField({
      name: "usedForVariations",
      type: "boolean",
      title: "Used for variations",
      initialValue: false,
    }),
    defineField({
      name: "options",
      type: "array",
      title: "Options",
      of: [defineArrayMember({ type: "string" })],
    }),
  ],
});
