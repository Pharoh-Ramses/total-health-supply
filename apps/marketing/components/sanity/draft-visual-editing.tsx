"use client";

import { useRouter } from "next/navigation";
import { VisualEditing, type VisualEditingProps } from "next-sanity/visual-editing";
import { useCallback } from "react";

export function MarketingVisualEditing() {
  const router = useRouter();
  const refresh = useCallback<NonNullable<VisualEditingProps["refresh"]>>((payload) => {
    if (payload.source !== "manual" && payload.source !== "mutation") return false;
    router.refresh();
    return new Promise((resolve) => {
      window.setTimeout(resolve, 1000);
    });
  }, [router]);

  return <VisualEditing refresh={refresh} />;
}
