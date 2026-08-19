/**
 * Sanity checks for Square receipt notes on the order detail page.
 * Run: npx tsx scripts/verify-order-note-unit.ts
 */
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { OrderNote } from "../components/account/order-note";
import {
  formatSquareReceiptNote,
  parseOrderNote,
} from "../lib/commerce/order-note";

const receiptUrl =
  "https://squareupsandbox.com/receipt/preview/1GCYrFCI7RjvU6f3jYYy9rJKgATZY";

const formatted = formatSquareReceiptNote(receiptUrl);
assert.equal(formatted, `Square receipt: ${receiptUrl}`);

const receiptOnly = parseOrderNote(formatted);
assert.equal(receiptOnly.receiptUrl, receiptUrl);
assert.equal(receiptOnly.text, null);

const mixed = parseOrderNote(`Leave at the side door. Square receipt: ${receiptUrl}`);
assert.equal(mixed.receiptUrl, receiptUrl);
assert.equal(mixed.text, "Leave at the side door.");

const plain = parseOrderNote("Please include extra gauze.");
assert.equal(plain.receiptUrl, null);
assert.equal(plain.text, "Please include extra gauze.");

assert.equal(parseOrderNote("Square receipt: javascript:alert(1)").receiptUrl, null);
assert.equal(parseOrderNote("Square receipt: not-a-url").receiptUrl, null);

const receiptHtml = renderToStaticMarkup(
  createElement(OrderNote, { note: formatted }),
);
assert.match(receiptHtml, /View Square receipt/);
assert.ok(receiptHtml.includes(`href="${receiptUrl}"`));
assert.match(receiptHtml, /overflow-hidden/);
assert.match(receiptHtml, /min-w-0/);
assert.doesNotMatch(receiptHtml, />Square receipt:/);
assert.doesNotMatch(
  receiptHtml,
  />https:\/\/squareupsandbox\.com\/receipt\/preview\//,
);

const plainHtml = renderToStaticMarkup(
  createElement(OrderNote, { note: "Please include extra gauze." }),
);
assert.match(plainHtml, /Please include extra gauze\./);
assert.match(plainHtml, /break-all/);
assert.doesNotMatch(plainHtml, /View Square receipt/);

console.log("order-note-unit: all checks passed");
