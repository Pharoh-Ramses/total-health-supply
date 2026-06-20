import { type SchemaTypeDefinition } from "sanity";
import { brand } from "./brand";
import { homepage } from "./homepage";
import { dimensions } from "./objects/dimensions";
import { heroPromo } from "./objects/heroPromo";
import { industrySegment } from "./objects/industrySegment";
import { partnerLogo } from "./objects/partnerLogo";
import { productAttribute } from "./objects/productAttribute";
import { productVariation } from "./objects/productVariation";
import { seo } from "./objects/seo";
import { testimonial } from "./objects/testimonial";
import { trustStat } from "./objects/trustStat";
import { wooImage } from "./objects/wooImage";
import { product } from "./product";
import { productCategory } from "./productCategory";

export const schema: { types: SchemaTypeDefinition[] } = {
  types: [
    homepage,
    product,
    productCategory,
    brand,
    heroPromo,
    industrySegment,
    trustStat,
    testimonial,
    partnerLogo,
    wooImage,
    productAttribute,
    productVariation,
    dimensions,
    seo,
  ],
};
