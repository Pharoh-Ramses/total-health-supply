"use client";

import Script from "next/script";
import { useCallback, useEffect, useState } from "react";

export type SquareWebPaymentsConfig = {
  applicationId: string;
  locationId: string;
  webPaymentsSdkUrl: string;
};

export type SquareCardStatus =
  | { kind: "loading" }
  | { kind: "ready" }
  | { kind: "failed"; message: string };

export type SquareCardInput = ReturnType<typeof useSquareCard>;

const UNAVAILABLE =
  "Secure card entry is temporarily unavailable. Reload this page or contact customer care for help.";

/** Owns one Square Web Payments card: the SDK script, the hosted fields, and tokenizing them. */
export function useSquareCard({
  applicationId,
  locationId,
  webPaymentsSdkUrl,
}: SquareWebPaymentsConfig) {
  const [scriptReady, setScriptReady] = useState(false);
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [card, setCard] = useState<SquareCard | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!scriptReady || !container) return;
    let cancelled = false;
    let attached: SquareCard | null = null;

    const target = container;
    async function attach() {
      try {
        if (!window.Square)
          throw new Error("Square Web Payments SDK failed to load.");
        const payments = await window.Square.payments(
          applicationId,
          locationId,
        );
        const created = await payments.card();
        if (cancelled) {
          await created.destroy();
          return;
        }
        attached = created;
        await created.attach(target);
        if (!cancelled) setCard(created);
      } catch {
        if (!cancelled) setFailed(true);
      }
    }

    void attach();
    return () => {
      cancelled = true;
      setCard(null);
      if (attached) void attached.destroy().catch(() => {});
    };
  }, [applicationId, locationId, scriptReady, container]);

  const status: SquareCardStatus = failed
    ? { kind: "failed", message: UNAVAILABLE }
    : card
      ? { kind: "ready" }
      : { kind: "loading" };

  /** Resolves to a single-use source id, or throws an Error whose message is safe to show. */
  const tokenize = useCallback(
    async (details: SquareVerificationDetails): Promise<string> => {
      if (!card) throw new Error("Card form is not ready yet.");
      const result = await card.tokenize(details);
      if (result.status !== "OK" || !result.token) {
        throw new Error(
          result.errors?.[0]?.message ||
            "Check your card details and try again.",
        );
      }
      return result.token;
    },
    [card],
  );

  return {
    status,
    tokenize,
    webPaymentsSdkUrl,
    attachTo: setContainer,
    scriptLoaded: useCallback(() => setScriptReady(true), []),
    scriptFailed: useCallback(() => setFailed(true), []),
  };
}

export function SquareCardField({
  card,
  label = "Card",
}: {
  card: SquareCardInput;
  label?: string;
}) {
  const { status, attachTo, webPaymentsSdkUrl, scriptLoaded, scriptFailed } =
    card;
  return (
    <div>
      <Script
        src={webPaymentsSdkUrl}
        strategy="afterInteractive"
        onReady={scriptLoaded}
        onError={scriptFailed}
      />
      <p className="mb-2 font-display text-sm font-medium text-ink">{label}</p>
      <div
        ref={attachTo}
        className="min-h-[90px] rounded-md border border-border bg-bg px-3 py-3"
      />
      {status.kind === "loading" ? (
        <p className="mt-2 text-sm text-muted">Loading secure card fields…</p>
      ) : status.kind === "failed" ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {status.message}
        </p>
      ) : null}
    </div>
  );
}
