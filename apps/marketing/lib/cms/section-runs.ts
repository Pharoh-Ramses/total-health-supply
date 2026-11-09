export type SectionRun<Section, Browse extends Section> =
  | { kind: "single"; section: Section }
  | { kind: "browse"; sections: [Browse, ...Browse[]] };

export function groupBrowseRuns<Section, Browse extends Section>(
  sections: readonly Section[],
  isBrowse: (section: Section) => section is Browse,
): SectionRun<Section, Browse>[] {
  const runs: SectionRun<Section, Browse>[] = [];
  for (const section of sections) {
    const last = runs.at(-1);
    if (!isBrowse(section)) runs.push({ kind: "single", section });
    else if (last?.kind === "browse") last.sections.push(section);
    else runs.push({ kind: "browse", sections: [section] });
  }
  return runs;
}
