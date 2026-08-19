"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import {
  reorderOrderAction,
  reorderPurchaseAction,
} from "@/app/actions/cart";
import { Button } from "@/components/ui/button";

type ReorderButtonProps = {
  kind: "order" | "purchase";
  id: string;
  label?: string;
  size?: "sm" | "md";
  className?: string;
};

export function ReorderButton({
  kind,
  id,
  label = "Reorder",
  size = "sm",
  className,
}: ReorderButtonProps) {
  const router = useRouter();
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  return (
    <div className={className}>
      <Button
        type="button"
        size={size}
        disabled={isPending}
        onClick={() => {
          setMessage(null);
          startTransition(async () => {
            const result =
              kind === "order"
                ? await reorderOrderAction(id)
                : await reorderPurchaseAction(id);

            if (result.ok) {
              router.push("/cart");
              router.refresh();
              return;
            }

            setMessage(result.error);
          });
        }}
      >
        {isPending ? "Adding…" : label}
      </Button>
      {message ? (
        <p className="mt-2 max-w-xs text-pretty font-display text-xs text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
