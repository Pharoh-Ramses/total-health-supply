import { type TextareaHTMLAttributes, forwardRef } from "react";

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea({ className = "", ...props }, ref) {
    return (
      <textarea
        ref={ref}
        className={[
          "min-h-32 w-full resize-y rounded-md border border-border bg-bg px-4 py-3 font-display text-sm text-ink",
          "placeholder:text-muted",
          "transition-[border-color,box-shadow] duration-[var(--duration-fast)]",
          "hover:border-border-strong",
          "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20",
          className,
        ].join(" ")}
        {...props}
      />
    );
  },
);
