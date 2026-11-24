import { describe, expect, test } from "vitest";

import {
  generateApiKey,
  generateWebhookSecret,
  parseApiOrderPayload,
  sha256Hex,
  signWebhookPayload,
  validateWebhookUrl,
  verifyWebhookSignature,
} from "./clientApi";

describe("sha256Hex", () => {
  test("computes standard lowercase hex SHA-256 digests", async () => {
    expect(await sha256Hex("")).toBe(
      "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
    );
    expect(await sha256Hex("hello")).toBe(
      "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
    );
  });
});

describe("generateApiKey & generateWebhookSecret", () => {
  test("generates ths_live_ keys with 17-char prefix and matching SHA-256 hash", async () => {
    const first = await generateApiKey();
    const second = await generateApiKey();

    expect(first.rawKey).toMatch(/^ths_live_[0-9a-f]{48}$/);
    expect(first.prefix).toBe(first.rawKey.slice(0, 17));
    expect(first.prefix).toHaveLength(17);
    expect(first.keyHash).toBe(await sha256Hex(first.rawKey));
    expect(second.rawKey).not.toBe(first.rawKey);
    expect(second.keyHash).not.toBe(first.keyHash);
  });

  test("generates unique whsec_ secrets with 32 random bytes", () => {
    const first = generateWebhookSecret();
    const second = generateWebhookSecret();

    expect(first).toMatch(/^whsec_[0-9a-f]{64}$/);
    expect(second).toMatch(/^whsec_[0-9a-f]{64}$/);
    expect(second).not.toBe(first);
  });
});

describe("webhook HMAC-SHA256 signing and verification", () => {
  test("signs timestamp.body and verifies matching signatures", async () => {
    const secret = generateWebhookSecret();
    const timestamp = 1_760_000_000;
    const body = JSON.stringify({ event: "order.shipped", orderId: "ord_1" });

    const signature = await signWebhookPayload(secret, timestamp, body);
    expect(signature).toMatch(/^sha256=[0-9a-f]{64}$/);

    expect(
      await verifyWebhookSignature(secret, timestamp, body, signature),
    ).toBe(true);
    expect(
      await verifyWebhookSignature(secret, timestamp + 1, body, signature),
    ).toBe(false);
    expect(
      await verifyWebhookSignature(secret, timestamp, `${body} `, signature),
    ).toBe(false);
    expect(
      await verifyWebhookSignature("whsec_wrong", timestamp, body, signature),
    ).toBe(false);
    expect(
      await verifyWebhookSignature(secret, timestamp, body, "sha256=deadbeef"),
    ).toBe(false);
    expect(await verifyWebhookSignature("", timestamp, body, signature)).toBe(
      false,
    );
  });
});

describe("validateWebhookUrl", () => {
  test("accepts public HTTPS URLs", () => {
    expect(validateWebhookUrl("https://hooks.example.com/ths")).toEqual({
      ok: true,
      url: "https://hooks.example.com/ths",
    });
    expect(
      validateWebhookUrl("  https://api.clinic-shop.org:8443/webhooks?v=1  "),
    ).toEqual({
      ok: true,
      url: "https://api.clinic-shop.org:8443/webhooks?v=1",
    });
    expect(validateWebhookUrl("https://172.15.0.1/hook").ok).toBe(true);
    expect(validateWebhookUrl("https://172.32.0.1/hook").ok).toBe(true);
    expect(validateWebhookUrl("https://8.8.8.8/hook").ok).toBe(true);
  });

  test("rejects non-HTTPS, credentials, localhost, and private/link-local hosts", () => {
    const rejected = [
      "",
      "not-a-url",
      "http://hooks.example.com/ths",
      "ftp://hooks.example.com/ths",
      "https://user:pass@hooks.example.com/ths",
      "https://user@hooks.example.com/ths",
      "https://localhost/hook",
      "https://localhost./hook",
      "https://api.localhost/hook",
      "https://127.0.0.1/hook",
      "https://127.12.34.56/hook",
      "https://10.0.0.5/hook",
      "https://172.16.0.1/hook",
      "https://172.31.255.254/hook",
      "https://192.168.1.10/hook",
      "https://169.254.169.254/latest/meta-data",
      "https://0.0.0.0/hook",
      "https://[::1]/hook",
      "https://[::]/hook",
      "https://[fc00::1]/hook",
      "https://[fd12:3456:789a::1]/hook",
      "https://[fe80::1]/hook",
      "https://[::ffff:127.0.0.1]/hook",
      "https://[::ffff:10.0.0.1]/hook",
    ];
    for (const candidate of rejected) {
      expect(validateWebhookUrl(candidate).ok, candidate).toBe(false);
    }
  });
});

describe("parseApiOrderPayload", () => {
  test("parses valid payloads and defaults country to US", () => {
    const parsed = parseApiOrderPayload({
      externalOrderId: "  EXT-101 ",
      shipTo: {
        name: "Ada Buyer",
        address1: "1 Main St",
        city: "Irvine",
        state: "CA",
        postcode: "92618",
      },
      items: [{ sku: "GLV-1", quantity: 2, sellUnitPrice: 14.995 }],
    });
    expect(parsed).toEqual({
      ok: true,
      value: {
        externalOrderId: "EXT-101",
        shipTo: {
          name: "Ada Buyer",
          address1: "1 Main St",
          city: "Irvine",
          state: "CA",
          postcode: "92618",
          country: "US",
        },
        items: [{ sku: "GLV-1", quantity: 2, sellUnitPrice: 15 }],
      },
    });
  });

  test("rejects malformed order payloads", () => {
    expect(parseApiOrderPayload(null).ok).toBe(false);
    expect(parseApiOrderPayload({ externalOrderId: "", shipTo: {}, items: [] }).ok).toBe(
      false,
    );
    expect(
      parseApiOrderPayload({
        externalOrderId: "EXT-1",
        shipTo: {
          name: "Ada",
          address1: "1 Main St",
          city: "Irvine",
          state: "CA",
          postcode: "92618",
        },
        items: [{ sku: "GLV-1", quantity: 1.5 }],
      }).ok,
    ).toBe(false);
    expect(
      parseApiOrderPayload({
        externalOrderId: "EXT-1",
        shipTo: {
          name: "Ada",
          address1: "1 Main St",
          city: "Irvine",
          state: "CA",
          postcode: "92618",
        },
        items: [{ sku: "GLV-1", quantity: 1, sellUnitPrice: -1 }],
      }).ok,
    ).toBe(false);
  });
});
