import { IndustryIcon } from "@/components/home/industry-icons";
import type { IndustrySegment } from "@/lib/payload/homepage-types";

type IndustryStripProps = {
  segments: IndustrySegment[];
};

export function IndustryStrip({ segments }: IndustryStripProps) {
  return (
    <section className="border-b border-border bg-primary-subtle">
      <div className="mx-auto w-full max-w-7xl px-6 py-10">
        <h2 className="text-center font-display text-lg font-semibold text-ink sm:text-xl">
          Serving the industry
        </h2>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          {segments.map((segment) => (
            <li
              key={segment.title}
              className="flex flex-col items-center gap-3 rounded-lg border border-border/60 bg-bg px-4 py-5 text-center"
            >
              <span className="flex size-12 items-center justify-center rounded-full bg-surface text-primary">
                <IndustryIcon iconKey={segment.iconKey} />
              </span>
              <span className="font-display text-sm font-medium leading-snug text-ink">
                {segment.title}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
