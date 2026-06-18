import { type SchemaTypeDefinition } from "sanity";
import { brand } from "./brand";
import { dimensions } from "./objects/dimensions";
import { productAttribute } from "./objects/productAttribute";
import { productVariation } from "./objects/productVariation";
import { seo } from "./objects/seo";
import { wooImage } from "./objects/wooImage";
import { product } from "./product";
import { productCategory } from "./productCategory";

export const schema: { types: SchemaTypeDefinition[] } = {
  types: [
    product,
    productCategory,
    brand,
    wooImage,
    productAttribute,
    productVariation,
    dimensions,
    seo,
  ],
};
