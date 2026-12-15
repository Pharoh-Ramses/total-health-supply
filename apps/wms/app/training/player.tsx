"use client";

import { useEffect, useRef, useState } from "react";

import { formatTime, type Lesson } from "./lessons";

function revealCue(row: HTMLLIElement | null) {
  const list = row?.parentElement;
  if (!row || !list || list.matches(":focus-within")) return;
  const top = row.offsetTop;
  if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) {
    list.scrollTop = top;
  }
}

export function Player({ lesson }: { lesson: Lesson }) {
  const src = `/training/media/${lesson.id}`;
  const video = useRef<HTMLVideoElement>(null);
  const transcript = useRef<HTMLTrackElement>(null);
  const [cues, setCues] = useState<VTTCue[] | null>(null);
  const [active, setActive] = useState<number | undefined>(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = transcript.current;
    if (!element) return;
    const { track } = element;
    element.onload = () => {
      const lines = Array.from(track.cues ?? []);
      setCues(lines.filter((cue) => cue instanceof VTTCue));
    };
    element.onerror = () => setCues([]);
    track.oncuechange = () => {
      const current = track.activeCues;
      setActive(current?.[current.length - 1]?.startTime);
    };
    track.mode = "hidden";
    return () => {
      element.onload = null;
      element.onerror = null;
      track.oncuechange = null;
    };
  }, []);

  function seek(startTime: number) {
    if (!video.current) return;
    const firstMillisecondInsideCue = startTime + 0.001;
    video.current.currentTime = firstMillisecondInsideCue;
    video.current.focus();
  }

  return (
    <div className="grid gap-5 lg:grid-cols-[2fr_1fr] lg:gap-6">
      <figure className="min-w-0">
        <video
          ref={video}
          aria-label={lesson.title}
          src={`${src}.mp4`}
          controls
          playsInline
          preload="metadata"
          className="aspect-video w-full rounded-lg bg-black"
          onError={(event) => {
            if (event.target === event.currentTarget) setFailed(true);
          }}
        >
          <track
            ref={transcript}
            src={`${src}.vtt`}
            kind="metadata"
            label="English transcript"
            srcLang="en"
          />
          <a href={`${src}.mp4`}>Open the video</a>
        </video>
        <figcaption className="mt-3">
          <h2 className="text-xl" aria-live="polite">
            {lesson.title}
          </h2>
          <p className="mt-1 text-sm text-ink-secondary">{lesson.summary}</p>
          {failed && (
            <p role="alert" className="mt-2 text-danger">
              The video couldn’t load. Reload this page to retry.
            </p>
          )}
        </figcaption>
      </figure>

      <section className="flex max-h-80 flex-col rounded-lg border border-border lg:max-h-none lg:[contain:size]">
        <div className="border-b border-border px-4 py-3">
          <h2 className="text-lg">Transcript</h2>
          <p className="font-display text-sm text-ink-secondary">
            Select a line to jump to that step.
          </p>
        </div>
        {cues?.length ? (
          <ol className="wms-scroll relative overflow-y-auto p-1.5">
            {cues.map(({ startTime, text }) => (
              <li key={startTime} ref={active === startTime ? revealCue : undefined}>
                <button
                  type="button"
                  disabled={failed}
                  onClick={() => seek(startTime)}
                  aria-current={active === startTime ? "time" : undefined}
                  className="flex w-full cursor-pointer gap-3 rounded-md px-2.5 py-3 text-left text-sm leading-relaxed hover:bg-surface disabled:cursor-default aria-[current=time]:bg-primary-subtle"
                >
                  <span className="shrink-0 font-display font-semibold text-primary tabular-nums">
                    <span className="sr-only">Jump to </span>
                    {formatTime(startTime)}
                  </span>
                  {text}
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <p role="status" className="p-4 text-sm text-ink-secondary">
            {cues ? "Transcript unavailable. The video includes captions." : "Loading transcript…"}
          </p>
        )}
      </section>
    </div>
  );
}
