import { type SchemaTypeDefinition } from "sanity";
import { brand } from "./brand";
import { homepage } from "./homepage";
import { legalPage } from "./legalPage";
import { practiceSolution } from "./practiceSolution";
import { dimensions } from "./objects/dimensions";
import { heroPromo } from "./objects/heroPromo";
import { industrySegment } from "./objects/industrySegment";
import { partnerLogo } from "./objects/partnerLogo";
import { productAttribute } from "./objects/productAttribute";
import { productVariation } from "./objects/productVariation";
import { seo } from "./objects/seo";
import { solutionBenefit } from "./objects/solutionBenefit";
import { solutionProductCollection } from "./objects/solutionProductCollection";
import { testimonial } from "./objects/testimonial";
import { trustStat } from "./objects/trustStat";
import { wooImage } from "./objects/wooImage";
import { product } from "./product";
import { productCategory } from "./productCategory";

export const schema: { types: SchemaTypeDefinition[] } = {
  types: [
    homepage,
    legalPage,
    practiceSolution,
    product,
    productCategory,
    brand,
    heroPromo,
    industrySegment,
    trustStat,
    testimonial,
    partnerLogo,
    solutionBenefit,
    solutionProductCollection,
    wooImage,
    productAttribute,
    productVariation,
    dimensions,
    seo,
  ],
};
