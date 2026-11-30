import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type ChoiceOptionProps = {
  name: string;
  value: string;
  checked: boolean;
  onSelect: () => void;
  layout?: "card" | "row";
  children: ReactNode;
};

export function ChoiceOption({
  name,
  value,
  checked,
  onSelect,
  layout = "card",
  children,
}: ChoiceOptionProps) {
  return (
    <label
      className={cn(
        "relative flex cursor-pointer items-start gap-3 text-left transition-colors duration-[var(--duration-fast)]",
        layout === "card"
          ? "rounded-md border px-3.5 py-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-bg"
          : "px-3 py-2.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-inset has-[:focus-visible]:ring-primary",
        layout === "card" &&
          (checked
            ? "border-primary bg-primary-subtle/50"
            : "border-border hover:border-border-strong hover:bg-surface"),
        layout === "row" &&
          (checked ? "bg-primary-subtle/50" : "hover:bg-surface"),
      )}
    >
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={onSelect}
        className="peer sr-only"
      />
      <ChoiceIndicator checked={checked} />
      {children}
    </label>
  );
}

function ChoiceIndicator({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "mt-0.5 flex size-[1.125rem] shrink-0 items-center justify-center rounded-full border transition-colors duration-[var(--duration-fast)]",
        checked
          ? "border-primary bg-primary text-bg"
          : "border-border-input bg-bg",
      )}
    >
      {checked ? (
        <svg
          viewBox="0 0 16 16"
          className="size-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.25"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m3.75 8.5 2.75 2.75 5.75-6" />
        </svg>
      ) : null}
    </span>
  );
}
