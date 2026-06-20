import { defineField, defineType } from "sanity";

export const testimonial = defineType({
  name: "testimonial",
  title: "Testimonial",
  type: "object",
  fields: [
    defineField({
      name: "quote",
      type: "text",
      title: "Quote",
      rows: 4,
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "author",
      type: "string",
      title: "Author",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "role",
      type: "string",
      title: "Role / title",
    }),
    defineField({
      name: "organization",
      type: "string",
      title: "Organization",
    }),
  ],
  preview: {
    select: { author: "author", quote: "quote" },
    prepare({ author, quote }) {
      return {
        title: author,
        subtitle: quote?.slice(0, 80),
      };
    },
  },
});
