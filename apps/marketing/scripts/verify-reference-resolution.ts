import assert from "node:assert/strict";
import { evaluate, parse } from "groq-js";

import { PAGE_BY_PATH_QUERY } from "../lib/cms/queries";

const value = await evaluate(parse(PAGE_BY_PATH_QUERY), {
  dataset: [{
    _id: "homePage",
    _type: "homePage",
    sections: [
      { _type: "practiceDirectory", practices: [{ _ref: "missing-practice" }] },
      { _type: "testimonials", items: [{ _ref: "missing-testimonial" }] },
      { _type: "partners", items: [{ _ref: "missing-partner" }] },
    ],
  }],
  params: { path: "/", slug: "" },
});
const output = JSON.stringify(await value.get());
assert.equal(output.includes('"practices":[]'), true, "Unpublished practices must not leave null renderer inputs.");
assert.equal(output.includes('"items":[null]'), false, "Unpublished testimonials and partners must not leave null renderer inputs.");
console.log("unresolved CMS references are omitted");
