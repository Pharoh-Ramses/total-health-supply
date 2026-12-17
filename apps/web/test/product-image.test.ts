// @vitest-environment jsdom

import { act, createElement, type ReactElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, onTestFinished, vi } from "vitest";

import { ProductMedia } from "@/components/product-detail/product-media";
import { ProductImage } from "@/components/product-image";

const supplier =
  "https://totalhealth.supply/wp-content/uploads/2019/04/hcg25.jpg";
const strip = `${location.origin}/shop-static/product-illustrations/hcg-strip.webp`;

function imageTest() {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  onTestFinished(async () => {
    await act(() => root.unmount());
    vi.unstubAllGlobals();
  });
  const image = () => container.querySelector("img")!;
  return {
    container,
    image,
    render: (element: ReactElement) => act(() => root.render(element)),
    fail: () =>
      act(() => {
        image().dispatchEvent(new Event("error"));
      }),
  };
}

it("retries the supplier for each variant and falls back to the selected SKU", async () => {
  const { container, image, render, fail } = imageTest();
  const show = (sku: string, src: string | null) =>
    render(
      createElement(ProductMedia, { sku, src, alt: "Test strip", unit: "Box" }),
    );

  await show("WOO-84688", supplier);
  expect(decodeURIComponent(image().src)).toContain(supplier);
  expect(container.textContent).not.toContain("AI illustration");
  await fail();
  expect(image().src).toBe(strip);
  expect(container.textContent).toContain("AI illustration");
  expect(container.textContent).toContain("packaging may look different");
  await fail();
  expect(container.querySelector("img")).toBeNull();
  expect(container.textContent).toContain("No photo available");
  expect(container.textContent).not.toContain("AI illustration");

  await show("004670", supplier);
  expect(decodeURIComponent(image().src)).toContain(supplier);
  await fail();
  expect(image().src).toContain("/clear-bandage.webp");
  await show("WOO-84688", supplier);
  expect(decodeURIComponent(image().src)).toContain(supplier);
  await show("WOO-84688", null);
  expect(image().src).toBe(strip);
});

it.each(["grid", "row"] as const)(
  "labels the %s card only while it shows an illustration",
  async (layout) => {
    const { container, image, render, fail } = imageTest();
    const props = { layout, sku: "WOO-84688", alt: "", size: 80 };
    await render(createElement(ProductImage, { ...props, src: supplier }));
    expect(container.textContent).not.toContain("AI illustration");
    await fail();
    expect(image().src).toBe(strip);
    expect(container.textContent).toContain("AI illustration");
    await fail();
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).not.toContain("AI illustration");
    await render(createElement(ProductImage, { ...props, src: null }));
    expect(image().src).toBe(strip);
  },
);

it("describes illustrations on small thumbnails and leaves supplier alt text intact", async () => {
  const { container, image, render } = imageTest();
  const props = { sku: "WOO-84688", alt: "HCG test strip", size: 56 };
  await render(createElement(ProductImage, { ...props, src: null }));
  expect(image().alt).toBe("AI illustration of HCG test strip");
  expect(image().title).toBe(image().alt);
  expect(container.textContent).toBe("AI");
  await render(createElement(ProductImage, { ...props, src: supplier }));
  expect(image().alt).toBe(props.alt);
  expect(image().title).toBe("");
  expect(container.textContent).toBe("");
});
