import { average, formatSecondsShort, type QuestionTimings } from "@/app/utils/ukTiming";
import type { PsatSectionKey } from "@/lib/psat/types";

export type { QuestionTimings };
export { formatSecondsShort };

export type PsatTimingAvgs = {
  overall: number | null;
  math: number | null;
  rw: number | null;
};

export type PsatTimingPayload = {
  questionTimings: QuestionTimings;
  avgSecondsPerQuestion: PsatTimingAvgs;
};

function isMathSection(section?: string | null) {
  return section === "math" || section === "math1" || section === "math2";
}

function isRwSection(section?: string | null) {
  return section === "rw" || section === "rw1" || section === "rw2";
}

/** Per-question dwell times are keyed by question id (not stem text). */
export function buildPsatTimingPayload(
  questions: Array<{ id: string; section?: PsatSectionKey | string | null }>,
  timings: QuestionTimings
): PsatTimingPayload {
  const secondsFor = (q: { id: string }) => Number(timings[q.id]) || 0;

  const mathSecs = questions.filter((q) => isMathSection(q.section)).map(secondsFor);
  const rwSecs = questions.filter((q) => isRwSection(q.section)).map(secondsFor);
  const allSecs = questions.map(secondsFor);

  const positive = (secs: number[]) => secs.filter((s) => s > 0);

  return {
    questionTimings: { ...timings },
    avgSecondsPerQuestion: {
      overall: average(positive(allSecs)),
      math: average(positive(mathSecs)),
      rw: average(positive(rwSecs)),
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
