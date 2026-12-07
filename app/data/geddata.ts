// GED section metadata only — question content lives in Supabase (Phase 1 bank).

export type GEDSectionKey = "math" | "rla" | "science" | "social";

/** Diagnostic section order and planned counts (assembly happens server-side). */
export const GED_SECTIONS = [
  { key: "math" as const, label: "Mathematical Reasoning", count: 24 },
  { key: "rla" as const, label: "Reasoning Through Language Arts", count: 22 },
  { key: "science" as const, label: "Science", count: 19 },
  { key: "social" as const, label: "Social Studies", count: 15 },
];

export const GED_SECTION_LABELS: Record<GEDSectionKey, string> = {
  math: "Mathematical Reasoning",
  rla: "Reasoning Through Language Arts",
  science: "Science",
  social: "Social Studies",
};

/** Prefer `question.section`; fall back to legacy flat-array offsets (24/22/19/15). */
export function questionsForGedSection<T>(questions: T[], key: GEDSectionKey): T[] {
  const tagged = questions.filter(
    (q) => (q as { section?: string }).section === key
  );
  if (tagged.length) return tagged;

  let offset = 0;
  for (const sec of GED_SECTIONS) {
    if (sec.key === key) return questions.slice(offset, offset + sec.count);
    offset += sec.count;
  }
  return [];
}
