"use client";

import { useAuth } from "@clerk/nextjs";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import type { MemberResult, SavedProductsStore } from "@/lib/members/shopper";
import {
  getBrowserSavedProducts,
  getServerBrowserSavedProducts,
  subscribeBrowserSavedProducts,
  toggleBrowserSavedProduct,
  type SaveableProduct,
} from "@/lib/saved-products/browser-store";

type Store =
  | { kind: "resolving" }
  | { kind: "browser"; signedIn: boolean }
  | { kind: "member"; saved: ReadonlySet<string> };

type SavedProducts = {
  /** False until the shopper's store is known, so a save never lands in the wrong one. */
  ready: boolean;
  isSaved: (skuId: string) => boolean;
  /** Saves the product, or removes it when saved. Resolves once the write settles. */
  toggle: (product: SaveableProduct) => Promise<boolean>;
};

const SavedProductsContext = createContext<SavedProducts | null>(null);

const HINT_SEEN_KEY = "ths.savedProductsHint.v1";

function hintSeen(): boolean {
  try {
    return window.sessionStorage.getItem(HINT_SEEN_KEY) !== null;
  } catch {
    return false;
  }
}

function markHintSeen() {
  try {
    window.sessionStorage.setItem(HINT_SEEN_KEY, "1");
  } catch {}
}

const STORE_URL = "/member/saved-products";

async function fetchStore(): Promise<SavedProductsStore> {
  try {
    const response = await fetch(STORE_URL, { cache: "no-store" });
    const body = (await response.json()) as SavedProductsStore;
    return body.kind === "member" && Array.isArray(body.saved)
      ? body
      : { kind: "browser" };
  } catch {
    return { kind: "browser" };
  }
}

async function postSaved(skuId: string, saved: boolean): Promise<boolean> {
  try {
    const response = await fetch(STORE_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ skuId, saved }),
    });
    const body = (await response.json()) as MemberResult<null>;
    return body.ok === true;
  } catch {
    return false;
  }
}

function memberStore(result: SavedProductsStore): Store {
  return result.kind === "member"
    ? { kind: "member", saved: new Set(result.saved) }
    : { kind: "browser", signedIn: true };
}

export function SavedProductsProvider({ children }: { children: ReactNode }) {
  const { isLoaded, userId } = useAuth();
  const pathname = usePathname();
  const [resolved, setResolved] = useState<{
    userId: string;
    store: Store;
  } | null>(null);
  const [hint, setHint] = useState<{ signedIn: boolean } | null>(null);
  const browserSaved = useSyncExternalStore(
    subscribeBrowserSavedProducts,
    getBrowserSavedProducts,
    getServerBrowserSavedProducts,
  );

  const current = userId && resolved?.userId === userId ? resolved.store : null;
  // A signed-in shopper without a client is mid-onboarding, so check again on
  // each navigation. Once they are a member, their store stays put.
  const recheckOn = current?.kind === "member" ? null : pathname;

  useEffect(() => {
    if (!userId) return;
    let live = true;
    void fetchStore().then((result) => {
      if (live) setResolved({ userId, store: memberStore(result) });
    });
    return () => {
      live = false;
    };
  }, [userId, recheckOn]);

  const store = useMemo<Store>(() => {
    if (!isLoaded) return { kind: "resolving" };
    if (!userId) return { kind: "browser", signedIn: false };
    return current ?? { kind: "resolving" };
  }, [isLoaded, userId, current]);

  const isSaved = useCallback(
    (skuId: string) => {
      if (store.kind === "member") return store.saved.has(skuId);
      if (store.kind === "browser")
        return browserSaved.some((item) => item.skuId === skuId);
      return false;
    },
    [store, browserSaved],
  );

  const toggle = useCallback(
    async (product: SaveableProduct) => {
      if (store.kind === "resolving") return false;
      if (store.kind === "browser") {
        const adding = !browserSaved.some((item) => item.skuId === product._id);
        toggleBrowserSavedProduct(product);
        if (adding && !hintSeen()) {
          markHintSeen();
          setHint({ signedIn: store.signedIn });
        }
        return true;
      }

      const skuId = product._id;
      const adding = !store.saved.has(skuId);
      const flip = (saved: ReadonlySet<string>, on: boolean) => {
        const next = new Set(saved);
        if (on) next.add(skuId);
        else next.delete(skuId);
        return next;
      };
      const setSaved = (on: boolean) =>
        setResolved((prev) =>
          prev?.store.kind === "member"
            ? {
                ...prev,
                store: { kind: "member", saved: flip(prev.store.saved, on) },
              }
            : prev,
        );

      setSaved(adding);
      const succeeded = await postSaved(skuId, adding);
      if (!succeeded) setSaved(!adding);
      return succeeded;
    },
    [store, browserSaved],
  );

  const value = useMemo<SavedProducts>(
    () => ({ ready: store.kind !== "resolving", isSaved, toggle }),
    [store.kind, isSaved, toggle],
  );

  return (
    <SavedProductsContext.Provider value={value}>
      {children}
      {hint ? (
        <SavedHint signedIn={hint.signedIn} onClose={() => setHint(null)} />
      ) : null}
    </SavedProductsContext.Provider>
  );
}

export function useSavedProducts(): SavedProducts {
  const value = useContext(SavedProductsContext);
  if (!value)
    throw new Error("useSavedProducts needs a SavedProductsProvider.");
  return value;
}

function SavedHint({
  signedIn,
  onClose,
}: {
  signedIn: boolean;
  onClose: () => void;
}) {
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md items-start gap-3 rounded-lg border border-border bg-bg px-4 py-3 shadow-[var(--shadow-dropdown)] sm:inset-x-auto sm:right-6 sm:bottom-6"
    >
      <p className="flex-1 font-display text-sm text-ink">
        Saved on this device.{" "}
        <Link
          href={signedIn ? "/welcome" : "/sign-up?redirect_url=/welcome"}
          className="font-medium text-primary hover:underline"
        >
          Become a member
        </Link>{" "}
        to keep it.
      </p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Dismiss"
        className="-mr-1 -mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface hover:text-ink"
      >
        <svg
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          className="size-3.5"
          aria-hidden
        >
          <path d="m4 4 8 8M12 4l-8 8" strokeLinecap="round" />
        </svg>
      </button>
    </div>
  );
}
