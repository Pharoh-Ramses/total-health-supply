import { type InputHTMLAttributes, forwardRef } from "react";

type InputProps = InputHTMLAttributes<HTMLInputElement> & {
  inputSize?: "sm" | "md" | "lg";
};

const sizeClasses = {
  sm: "h-9 px-3 text-sm",
  md: "h-11 px-4 text-sm",
  lg: "h-12 px-4 text-base",
};

export const Input = forwardRef<HTMLInputElement, InputProps>(
  function Input({ inputSize = "md", className = "", ...props }, ref) {
    return (
      <input
        ref={ref}
        className={[
          "w-full rounded-md border border-border bg-bg font-display text-ink",
          "placeholder:text-muted",
          "transition-[border-color,box-shadow] duration-[var(--duration-fast)]",
          "hover:border-border-strong",
          "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20",
          sizeClasses[inputSize],
          className,
        ].join(" ")}
        {...props}
      />
    );
  },
);
