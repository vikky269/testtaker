/** UK assessment per-question + section timing helpers */

export type QuestionTimings = Record<string, number>; // question text → seconds spent viewing

export type UkSectionAvgs = {
  math: number | null;
  ela: number | null;
  science: number | null;
  overall: number | null;
};

export type UkTimingPayload = {
  questionTimings: QuestionTimings;
  avgSecondsPerQuestion: UkSectionAvgs;
};

export function average(nums: number[]): number | null {
  if (!nums.length) return null;
  return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10;
}

export function computeUkSectionAvgs(
  questions: Array<{ question: string; subject?: string }>,
  timings: QuestionTimings
): UkSectionAvgs {
  const bySubject = (subject: string) =>
    average(
      questions
        .filter((q) => (q.subject || '').toLowerCase() === subject)
        .map((q) => timings[q.question] ?? 0)
    );

  const all = average(questions.map((q) => timings[q.question] ?? 0));

  return {
    math: bySubject('math'),
    ela: bySubject('ela'),
    science: bySubject('science'),
    overall: all,
  };
}

export function buildUkTimingPayload(
  questions: Array<{ question: string; subject?: string }>,
  timings: QuestionTimings
): UkTimingPayload {
  return {
    questionTimings: { ...timings },
    avgSecondsPerQuestion: computeUkSectionAvgs(questions, timings),
  };
}

export function formatSecondsShort(s?: number | null): string {
  if (s == null || Number.isNaN(s)) return '—';
  const n = Math.max(0, Math.round(s));
  if (n < 60) return `${n}s`;
  const m = Math.floor(n / 60);
  const r = n % 60;
  return r ? `${m}m ${r}s` : `${m}m`;
}
