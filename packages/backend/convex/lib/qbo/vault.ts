import {
  base64UrlToBytes,
  bytesToBase64Url,
  isolatedBuffer,
  utf8Bytes,
  utf8String,
  type QboEnvironment,
} from "./protocol";
import type { IntuitApp } from "./intuit";

export type SealedTokens = string & { readonly __brand: "SealedQboTokens" };
export type SealBinding = { orgId: string; realmId: string; environment: QboEnvironment };
export type Vault = {
  seal(pair: { accessToken: string; refreshToken: string }, binding: SealBinding): Promise<SealedTokens>;
  open(sealed: string, binding: SealBinding): Promise<{ accessToken: string; refreshToken: string } | null>;
};

function isSealedTokens(value: string): value is SealedTokens {
  return value.startsWith("v1.");
}

function aad(binding: SealBinding): Uint8Array {
  return utf8Bytes(`${binding.orgId}|${binding.realmId}|${binding.environment}`);
}

export function vaultFor(app: IntuitApp): Vault {
  return {
    async seal(pair, binding) {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const key = await app.vaultKey();
      const ciphertext = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv: isolatedBuffer(iv), additionalData: isolatedBuffer(aad(binding)) },
        key,
        isolatedBuffer(utf8Bytes(JSON.stringify(pair))),
      );
      const sealed = `v1.${bytesToBase64Url(iv)}.${bytesToBase64Url(new Uint8Array(ciphertext))}`;
      if (!isSealedTokens(sealed)) throw new Error("QuickBooks seal was empty");
      return sealed;
    },
    async open(sealed, binding) {
      const parts = sealed.split(".");
      if (parts.length !== 3 || parts[0] !== "v1") return null;
      const iv = base64UrlToBytes(parts[1] ?? "");
      const ciphertext = base64UrlToBytes(parts[2] ?? "");
      if (iv === null || ciphertext === null) return null;
      try {
        const key = await app.vaultKey();
        const clear = await crypto.subtle.decrypt(
          { name: "AES-GCM", iv: isolatedBuffer(iv), additionalData: isolatedBuffer(aad(binding)) },
          key,
          isolatedBuffer(ciphertext),
        );
        const parsed: unknown = JSON.parse(utf8String(clear));
        if (typeof parsed !== "object" || parsed === null) return null;
        if (!("accessToken" in parsed) || !("refreshToken" in parsed)) return null;
        const { accessToken, refreshToken } = parsed;
        if (typeof accessToken !== "string" || typeof refreshToken !== "string") return null;
        if (accessToken.length === 0 || refreshToken.length === 0) return null;
        return { accessToken, refreshToken };
      } catch {
        return null;
      }
    },
  };
}
