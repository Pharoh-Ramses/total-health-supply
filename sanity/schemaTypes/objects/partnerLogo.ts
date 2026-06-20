import { defineField, defineType } from "sanity";

export const partnerLogo = defineType({
  name: "partnerLogo",
  title: "Partner logo",
  type: "object",
  fields: [
    defineField({
      name: "name",
      type: "string",
      title: "Partner name",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "logo",
      type: "image",
      title: "Logo",
    }),
    defineField({
      name: "url",
      type: "url",
      title: "Website",
    }),
  ],
  preview: {
    select: { title: "name", media: "logo" },
  },
});
