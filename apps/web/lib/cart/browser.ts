import type { CartActionResult } from "@/app/actions/cart";

export async function changeBrowserCart(
  edit: () => Promise<CartActionResult>,
): Promise<CartActionResult> {
  try {
    return await (navigator.locks
      ? navigator.locks.request("ths-cart", edit)
      : edit());
  } catch {
    return {
      ok: false,
      error:
        "We couldn’t confirm the change. Check your cart before trying again.",
    };
  }
}
