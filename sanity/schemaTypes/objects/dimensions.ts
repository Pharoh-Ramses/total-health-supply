import { defineField, defineType } from "sanity";

export const dimensions = defineType({
  name: "dimensions",
  title: "Dimensions",
  type: "object",
  fields: [
    defineField({ name: "length", type: "string", title: "Length" }),
    defineField({ name: "width", type: "string", title: "Width" }),
    defineField({ name: "height", type: "string", title: "Height" }),
  ],
});
