import { UserButton } from "@clerk/nextjs";
import Link from "next/link";
import type { ReactNode } from "react";

import { ThemeToggle } from "@/components/theme-toggle";
import { WmsLogo } from "@/components/wms-logo";

export const metadata = { title: "Inventory training | THS WMS" };

export default function TrainingLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex max-w-7xl items-center gap-2 p-3 sm:gap-4 sm:px-6 lg:px-8">
          <WmsLogo compact />
          <Link
            href="/"
            className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-sm font-display text-sm font-medium text-primary hover:underline sm:mr-3"
          >
            <span aria-hidden>←</span> Back to WMS
          </Link>
          <ThemeToggle compact />
          <UserButton />
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6 lg:space-y-6 lg:px-8 lg:py-8">
        {children}
      </main>
    </>
  );
}
