"use client";

import { useMutation } from "convex/react";
import { useState } from "react";

import { api } from "@ths/backend/api";

export function SeedDemoButton({ label = "Load demo warehouse" }: { label?: string }) {
  const seed = useMutation(api.seed.demo);
  const [status, setStatus] = useState<string | null>(null);

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        className="inline-flex h-10 items-center rounded-md bg-primary px-4 font-display text-sm font-medium text-bg hover:bg-primary-hover"
        onClick={async () => {
          setStatus("Seeding…");
          try {
            await seed({});
            setStatus("Demo SKUs, clients, and channel policy loaded.");
          } catch (error) {
            setStatus(error instanceof Error ? error.message : "Seed failed.");
          }
        }}
      >
        {label}
      </button>
      {status ? <p className="font-display text-sm text-ink-secondary">{status}</p> : null}
    </div>
  );
}
