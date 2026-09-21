import type { ReactNode } from "react";

type PageHeaderProps = {
  eyebrow?: string;
  title: string;
  description?: string;
  children?: ReactNode;
};

export function PageHeader({
  eyebrow,
  title,
  description,
  children,
}: PageHeaderProps) {
  return (
    <header className="border-b border-border pb-8">
      {eyebrow ? (
        <p className="font-display text-sm font-semibold tracking-tight text-primary">
          {eyebrow}
        </p>
      ) : null}
      <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
        <div className={eyebrow ? "mt-2" : undefined}>
          <h1 className="font-display text-[clamp(1.85rem,3vw,2.5rem)] font-semibold leading-tight tracking-[-0.03em] text-ink">
            {title}
          </h1>
          {description ? (
            <p className="mt-3 max-w-2xl text-pretty text-base leading-relaxed text-ink-secondary">
              {description}
            </p>
          ) : null}
        </div>
        {children ? <div className="w-full max-w-md">{children}</div> : null}
      </div>
    </header>
  );
}
