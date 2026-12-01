import { type SelectHTMLAttributes, forwardRef } from "react";

import { cn } from "@/lib/utils";

type SelectProps = SelectHTMLAttributes<HTMLSelectElement> & {
  inputSize?: "sm" | "md" | "lg";
};

const sizeClasses = {
  sm: "h-9 px-3 text-sm",
  md: "h-11 px-3 text-sm",
  lg: "h-12 px-4 text-base",
};

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select({ inputSize = "md", className = "", children, ...props }, ref) {
    const hasWidthOverride = /\b(!?w-|max-w-|min-w-)/.test(className);

    return (
      <select
        ref={ref}
        className={cn(
          !hasWidthOverride && "w-full",
          "rounded-md border border-border bg-bg font-display text-ink",
          "transition-[border-color,box-shadow] duration-[var(--duration-fast)]",
          "hover:border-border-strong",
          "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20",
          "disabled:cursor-not-allowed disabled:opacity-50",
          sizeClasses[inputSize],
          className,
        )}
        {...props}
      >
        {children}
      </select>
    );
  },
);
