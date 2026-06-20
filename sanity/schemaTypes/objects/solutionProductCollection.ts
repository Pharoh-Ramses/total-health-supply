import { defineArrayMember, defineField, defineType } from "sanity";

export const solutionProductCollection = defineType({
  name: "solutionProductCollection",
  title: "Product collection",
  type: "object",
  fields: [
    defineField({
      name: "title",
      type: "string",
      title: "Filter label",
      validation: (rule) => rule.required(),
    }),
    defineField({
      name: "category",
      type: "reference",
      title: "Category",
      description:
        "Products in this category appear when this filter is selected.",
      to: [{ type: "productCategory" }],
    }),
    defineField({
      name: "products",
      type: "array",
      title: "Featured products",
      description:
        "Optional hand-picked products for this collection. Category products are included automatically.",
      of: [
        defineArrayMember({
          type: "reference",
          to: [{ type: "product" }],
        }),
      ],
    }),
  ],
  preview: {
    select: { title: "title", category: "category.title" },
    prepare({ title, category }) {
      return {
        title,
        subtitle: category ? `Category: ${category}` : "Manual products",
      };
    },
  },
});
