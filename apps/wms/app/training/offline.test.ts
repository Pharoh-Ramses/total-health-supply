// @vitest-environment jsdom

import { existsSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";

import { parseTrainingCues } from "@/scripts/training-cues";
import { courses, formatTime } from "./lessons";

for (const course of courses) {
  const directory = `../../docs/${course.id}-training`;
  const index = `${directory}/index.html`;
  if (!existsSync(index)) continue;

  test(`${course.title} offline links and transcripts match the staff player`, () => {
    const page = new DOMParser().parseFromString(readFileSync(index, "utf8"), "text/html");
    const links = page.querySelectorAll("nav a");
    const lists = page.querySelectorAll("details ol");
    expect(links).toHaveLength(course.lessons.length);
    expect(lists).toHaveLength(course.lessons.length);
    for (const [i, { id, title, summary, seconds }] of course.lessons.entries()) {
      expect(links[i].getAttribute("href")).toBe(`${id}.mp4`);
      expect(links[i].querySelector("span")?.textContent).toBe(title);
      expect(links[i].querySelector("small")?.textContent).toBe(summary);
      expect(links[i].querySelector("time")?.textContent).toBe(formatTime(seconds));
      const cues = parseTrainingCues(readFileSync(`${directory}/${id}.vtt`, "utf8"));
      const steps = lists[i].querySelectorAll("li");
      expect(steps).toHaveLength(cues.length);
      for (const [j, { start, text }] of cues.entries()) {
        const button = steps[j].querySelector("button");
        expect(Math.round(Number(button?.dataset.start) * 1000)).toBe(start);
        expect(steps[j].lastChild?.textContent).toBe(text);
      }
    }
  });
}
