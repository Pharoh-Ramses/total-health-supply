import Link from "next/link";

import { requireWmsAccess } from "@/lib/require-wms-access";

import { formatTime, lessons } from "./lessons";
import { Player } from "./player";

export default async function TrainingPage({
  searchParams,
}: {
  searchParams: Promise<{ lesson?: string | string[] }>;
}) {
  await requireWmsAccess();
  const { lesson } = await searchParams;
  const selected = lessons.find((item) => item.id === lesson) ?? lessons[0];

  return (
    <>
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Inventory training</h1>
        <p className="mt-1 text-sm text-ink-secondary sm:text-base">
          These videos use sample data. Practice only in a training warehouse.
        </p>
      </header>

      <nav aria-label="Inventory lessons" className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {lessons.map((item, index) => (
          <Link
            key={item.id}
            href={`/training?lesson=${item.id}`}
            aria-current={item === selected ? "page" : undefined}
            className="rounded-md border border-border px-3 py-2.5 font-display hover:border-primary aria-[current=page]:border-primary aria-[current=page]:bg-primary-subtle aria-[current=page]:text-primary sm:px-4 sm:py-3"
          >
            <span className="flex items-center justify-between text-xs font-medium text-ink-secondary">
              Lesson {index + 1}
              <time className="tabular-nums" dateTime={`PT${item.seconds}S`}>
                {formatTime(item.seconds)}
              </time>
            </span>
            <span className="mt-1 block text-sm font-semibold sm:text-base">{item.title}</span>
          </Link>
        ))}
      </nav>

      <Player key={selected.id} lesson={selected} />
    </>
  );
}
