import { beforeEach, expect, test, vi } from "vitest";
import { createCartItem, emptyCart, type Cart } from "@/lib/cart/types";
import {
  addToCartAction,
  removeCartItemAction,
  updateCartItemQuantityAction,
} from "@/app/actions/cart";

const product = {
  productId: "one",
  slug: "sponge",
  title: "Sponge",
  quantity: 4,
};
let cart: Cart;
const save = vi.fn(async (value: Cart) => {
  cart = value;
  return value.items.reduce((sum, item) => sum + item.quantity, 0);
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/cart/store", () => ({
  getCart: async () => cart,
  saveCart: (value: Cart) => save(value),
}));
vi.mock("@/lib/catalog/queries", () => ({
  getProductsByIds: async () => [
    {
      _id: "one",
      title: "Sponge",
      slug: "sponge",
      sku: "A",
      price: 4.05,
      distributionClass: "otc",
    },
  ],
}));
beforeEach(() => {
  cart = { ...emptyCart(), items: [createCartItem(product)] };
});

test.each([0, -1, 2.5, NaN, 1000])(
  "editing to %s keeps the previous quantity",
  async (value) => {
    expect(
      await updateCartItemQuantityAction(cart.items[0].key, value),
    ).toMatchObject({ ok: false });
    expect(cart.items[0].quantity).toBe(4);
  },
);

test("only explicit removal deletes a line", async () => {
  const key = cart.items[0].key;
  expect(await updateCartItemQuantityAction(key, 5)).toMatchObject({
    ok: true,
    itemCount: 5,
  });
  expect(await removeCartItemAction(key)).toMatchObject({
    ok: true,
    itemCount: 0,
  });
  expect(cart.items).toEqual([]);
});

test("adding to a line validates the combined quantity", async () => {
  expect(await addToCartAction({ ...product, quantity: 995 })).toMatchObject({
    ok: true,
    itemCount: 999,
  });
  expect(await addToCartAction(product)).toMatchObject({ ok: false });
  expect(cart.items[0].quantity).toBe(999);
});

test("a failed cart write never reports success", async () => {
  save.mockRejectedValueOnce(new Error("offline"));
  expect(await addToCartAction(product)).toMatchObject({ ok: false });
  expect(cart.items[0].quantity).toBe(4);
});

test("a missing listing cannot add an unpriced item to the cart", async () => {
  const before = cart;
  expect(
    await addToCartAction({ ...product, productId: "gone" }),
  ).toMatchObject({ ok: false });
  expect(cart).toBe(before);
});

test("adding from an old product page uses the current listing", async () => {
  cart = emptyCart();
  expect(
    await addToCartAction({ ...product, title: "Old title", slug: "old-slug" }),
  ).toMatchObject({ ok: true });
  expect(cart.items[0]).toMatchObject({
    title: product.title,
    slug: product.slug,
  });
});

test("a stale tab cannot change the other tab's quantity", async () => {
  cart.revision = 2;
  expect(
    await updateCartItemQuantityAction(cart.items[0].key, 6, 1),
  ).toMatchObject({ ok: false });
  expect(await removeCartItemAction(cart.items[0].key, 1)).toMatchObject({
    ok: false,
  });
  expect(cart.items[0].quantity).toBe(4);
});

test("legacy quantities are kept for review until the buyer selects a valid amount", async () => {
  const { parseCart } = await import("@/lib/cart/types");
  const { resolveUnitListPrice } = await import("@/lib/cart/products");
  const legacy = [
    createCartItem(product),
    { ...createCartItem(product), productId: "two", quantity: 2.5 },
  ];
  cart = parseCart(JSON.stringify({ items: legacy }));
  expect(cart.items).toHaveLength(2);
  expect(cart.items[0].quantity).toBe(4);
  const pending = cart.items[1];
  expect(pending.needsQuantity).toBe(true);
  const [listing] = await (
    await import("@/lib/catalog/queries")
  ).getProductsByIds(["one"]);
  expect(resolveUnitListPrice(pending, listing)).toBeNull();
  await updateCartItemQuantityAction(pending.key, 1, 0);
  expect(cart.items[1]).toMatchObject({ quantity: 1, needsQuantity: false });
});
