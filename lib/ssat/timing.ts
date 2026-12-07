import { average, formatSecondsShort, type QuestionTimings } from "@/app/utils/ukTiming";
import type { SsatSectionKey } from "@/lib/ssat/types";

export type { QuestionTimings };
export { formatSecondsShort };

export type SsatTimingAvgs = {
  overall: number | null;
  quantitative: number | null;
  reading: number | null;
  verbal: number | null;
};

export type SsatTimingPayload = {
  questionTimings: QuestionTimings;
  avgSecondsPerQuestion: SsatTimingAvgs;
};

/** quant1 / quant2 (middle & upper) and quantitative (elementary / practice). */
export function isQuantitativeSection(section?: string | null) {
  return section === "quantitative" || section === "quant1" || section === "quant2";
}

export function isReadingSection(section?: string | null) {
  return section === "reading";
}

export function isVerbalSection(section?: string | null) {
  return section === "verbal";
}

/** Per-question dwell times are keyed by question id (not stem text). */
export function buildSsatTimingPayload(
  questions: Array<{ id: string; section?: SsatSectionKey | string | null }>,
  timings: QuestionTimings
): SsatTimingPayload {
  const secondsFor = (q: { id: string }) => Number(timings[q.id]) || 0;

  const quantSecs = questions.filter((q) => isQuantitativeSection(q.section)).map(secondsFor);
  const readingSecs = questions.filter((q) => isReadingSection(q.section)).map(secondsFor);
  const verbalSecs = questions.filter((q) => isVerbalSection(q.section)).map(secondsFor);
  const allSecs = questions.map(secondsFor);

  const positive = (secs: number[]) => secs.filter((s) => s > 0);

  return {
    questionTimings: { ...timings },
    avgSecondsPerQuestion: {
      overall: average(positive(allSecs)),
      quantitative: average(positive(quantSecs)),
      reading: average(positive(readingSecs)),
      verbal: average(positive(verbalSecs)),
    },
  };
}

export function questionTimeSeconds(
  timings: QuestionTimings | null | undefined,
  questionId?: string | null
): number | null {
  if (!timings || !questionId) return null;
  const s = Number(timings[questionId]);
  return Number.isFinite(s) && s > 0 ? s : null;
}
