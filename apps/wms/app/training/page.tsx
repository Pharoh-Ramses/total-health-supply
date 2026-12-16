import Link from "next/link";

import { Tabs } from "@/components/ui";
import { requireWmsAccess } from "@/lib/require-wms-access";

import { courses, formatTime } from "./lessons";
import { Player } from "./player";

function selectLesson(id: string | string[] | undefined) {
  for (const course of courses) {
    const selected = course.lessons.find((item) => item.id === id);
    if (selected) return { course, selected };
  }
  return { course: courses[0], selected: courses[0].lessons[0] };
}

export default async function TrainingPage({
  searchParams,
}: {
  searchParams: Promise<{ lesson?: string | string[] }>;
}) {
  await requireWmsAccess();
  const { lesson } = await searchParams;
  const { course, selected } = selectLesson(lesson);

  return (
    <>
      <header>
        <h1 className="text-3xl font-semibold tracking-tight">Training</h1>
        <p className="mt-1 text-sm text-ink-secondary sm:text-base">
          These videos use sample data. Practice only in a training warehouse.
        </p>
      </header>

      <Tabs
        label="Training courses"
        items={courses.map((item) => ({
          href: `/training?lesson=${item.lessons[0].id}`,
          label: item.title,
          active: item === course,
        }))}
      />

      <nav aria-label={`${course.title} lessons`} className="grid grid-cols-2 gap-2 md:grid-cols-4">
        {course.lessons.map((item, index) => (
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
