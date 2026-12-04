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
          "rounded-md border border-border-input bg-bg font-display text-ink",
          "transition-[border-color,box-shadow] duration-[var(--duration-fast)]",
          "hover:border-ink-secondary",
          "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20",
          // An invalid field stays red while focused. The attribute selector outranks the focus color above.
          "aria-[invalid=true]:border-danger aria-[invalid=true]:focus:border-danger aria-[invalid=true]:focus:ring-danger/20",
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
