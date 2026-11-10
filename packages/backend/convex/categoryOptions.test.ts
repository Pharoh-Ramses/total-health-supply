import { convexTest } from "convex-test";
import { expect, test } from "vitest";

import { api } from "./_generated/api";
import schema from "./schema";
import { STAFF } from "../testing";

const modules = import.meta.glob("./**/!(*.*.*)*.*s");

test("category options name the parent so same-titled categories stay distinguishable", async () => {
  const t = convexTest(schema, modules).withIdentity(STAFF);
  await t.run(async (ctx) => {
    const wound = await ctx.db.insert("categories", {
      slug: "wound-care",
      title: "Wound Care",
      isRoot: true,
      productCount: 0,
    });
    const diag = await ctx.db.insert("categories", {
      slug: "diagnostics",
      title: "Diagnostics",
      isRoot: true,
      productCount: 0,
    });
    await ctx.db.insert("categories", {
      slug: "wound-acc",
      title: "Accessories",
      parentId: wound,
      isRoot: false,
      productCount: 0,
    });
    await ctx.db.insert("categories", {
      slug: "diag-acc",
      title: "Accessories",
      parentId: diag,
      isRoot: false,
      productCount: 0,
    });
  });

  const options = await t.query(api.skus.categoryOptions, {});

  expect(options.filter((option) => option.title === "Accessories")).toEqual(
    expect.arrayContaining([
      { slug: "wound-acc", title: "Accessories", parent: "Wound Care" },
      { slug: "diag-acc", title: "Accessories", parent: "Diagnostics" },
    ]),
  );
  expect(
    options.find((option) => option.slug === "wound-care")?.parent,
  ).toBeNull();
});
