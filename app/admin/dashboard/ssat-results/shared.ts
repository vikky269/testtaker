import { SECTION_LABELS } from '@/lib/ssat/types';

export interface SsatSubmission {
  id: string;
  created_at: string;
  full_name: string | null;
  email: string | null;
  questions: {
    question: string;
    options: string[];
    optionObjects?: { id: string; text: string }[];
    correctAnswer?: string;
    answer?: string;
    section?: string;
    id?: string;
    passage?: string;
    figureUrl?: string;
    figureAlt?: string;
  }[];
  answers: Record<string, string>;
  math_score: number | null;
  ela_score: number | null;
  science_score: number | null;
  overall_score: number | null;
  durations: any;
}

export function submissionMode(sub: SsatSubmission): 'diagnostic' | 'practice' | 'mock' {
  const raw = sub.durations?.assessment_mode || sub.durations?.mode;
  if (raw === 'practice') return 'practice';
  if (raw === 'diagnostic') return 'diagnostic';
  return 'mock';
}

export function modeLabel(sub: SsatSubmission): string {
  const mode = submissionMode(sub);
  if (mode === 'practice') return 'Practice';
  if (mode === 'diagnostic') return 'Diagnostic';
  const scope = sub.durations?.mock_scope;
  if (scope === 'full') return 'Full Mock';
  if (scope === 'single') return 'Mock';
  const qCount = sub.questions?.length ?? 0;
  return qCount >= 80 ? 'Full Mock' : 'Mock';
}

export function levelLabel(sub: SsatSubmission): string {
  const level = sub.durations?.level;
  if (level === 'elementary_3') return 'Elem 3';
  if (level === 'elementary_4') return 'Elem 4';
  if (level === 'middle') return 'Middle';
  if (level === 'upper') return 'Upper';
  return '';
}

export type SsatSubjectKind = 'quantitative' | 'reading' | 'verbal';

export function subjectTaken(sub: SsatSubmission, kind: SsatSubjectKind): boolean {
  const qs = sub.questions ?? [];
  return qs.some((q) => {
    const s = q.section || '';
    return kind === 'quantitative'
      ? s === 'quant1' || s === 'quant2' || s === 'quantitative'
      : s === kind;
  });
}

export function fmtSubjectScore(
  sub: SsatSubmission,
  kind: SsatSubjectKind,
  score: number | null
): string {
  if (!subjectTaken(sub, kind)) return 'Not selected';
  return score != null ? `${Math.round(score)}%` : '—';
}

export const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

export const fmtTime = (s?: number | null) =>
  s != null && s > 0 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : '—';

/**
 * Resolve the student's choice for a question.
 * Prefer question id — many SSAT verbal stems are identical, so stem-keyed answers collide.
 * If the stored value is a letter (A–D), map it through this question's options.
 */
export const studentAnswer = (
  q: {
    id?: string;
    question: string;
    options?: string[];
    optionObjects?: { id: string; text: string }[];
  },
  answers: Record<string, string>
): string | undefined => {
  const raw =
    (q.id ? answers?.[q.id] : undefined) ??
    // Only use stem lookup when this stem appears once in answers map usage;
    // still fall back for legacy rows that lack id keys.
    answers?.[q.question];

  if (raw == null || raw === '') return undefined;

  const letter = String(raw).trim();
  if (/^[A-D]$/i.test(letter)) {
    const L = letter.toUpperCase();
    if (q.optionObjects?.length) {
      const opt = q.optionObjects.find((o) => o.id === L);
      if (opt) return `${opt.id}. ${opt.text}`;
    }
    if (q.options?.length) {
      const opt = q.options.find(
        (o) =>
          o === L ||
          o.startsWith(`${L}.`) ||
          o.startsWith(`${L} `)
      );
      if (opt) {
        return opt.startsWith(`${L}.`) || opt.startsWith(`${L} `) ? opt : `${L}. ${opt}`;
      }
    }
    return L;
  }

  // Stem-keyed values may belong to another question with the same prompt text.
  // Drop them when they don't match this question's options.
  if (q.options?.length) {
    const matchesOption = q.options.some((o) => {
      const oLetter = String(o).trim().match(/^([A-D])\b/i)?.[1]?.toUpperCase();
      const rawLetter = String(raw).trim().match(/^([A-D])\b/i)?.[1]?.toUpperCase();
      return (
        o === raw ||
        String(raw).startsWith(o) ||
        o.startsWith(String(raw)) ||
        (!!oLetter && !!rawLetter && oLetter === rawLetter)
      );
    });
    if (!matchesOption && answers?.[q.id ?? ''] == null) return undefined;
  }

  return String(raw);
};

export const isCorrect = (
  q: {
    id?: string;
    question: string;
    correctAnswer?: string;
    answer?: string;
    options?: string[];
    optionObjects?: { id: string; text: string }[];
  },
  answers: Record<string, string>
) => {
  const given = studentAnswer(q, answers);
  const want = q.correctAnswer || q.answer;
  if (!given || !want) return false;

  const givenLetter = String(given).trim().match(/^([A-D])\b/i)?.[1]?.toUpperCase();
  const wantLetter = String(want).trim().match(/^([A-D])\b/i)?.[1]?.toUpperCase();
  if (givenLetter && wantLetter) return givenLetter === wantLetter;

  return (
    given === want ||
    String(given).startsWith(`${want}.`) ||
    String(want).startsWith(`${given}.`)
  );
};

export function questionsBySection(
  sub: SsatSubmission
): { key: string; label: string; qs: SsatSubmission['questions'] }[] {
  const qs = sub.questions ?? [];
  const hasSections = qs.some((q) => q.section);
  if (!hasSections) {
    return qs.length ? [{ key: 'all', label: 'Questions', qs }] : [];
  }

  const order = ['quant1', 'quantitative', 'reading', 'verbal', 'quant2'];
  const buckets = new Map<string, SsatSubmission['questions']>();
  for (const q of qs) {
    const key = q.section || 'other';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(q);
  }

  const out: { key: string; label: string; qs: SsatSubmission['questions'] }[] = [];
  for (const key of order) {
    const block = buckets.get(key);
    if (!block?.length) continue;
    out.push({
      key,
      label: (SECTION_LABELS as Record<string, string>)[key] || key,
      qs: block,
    });
    buckets.delete(key);
  }
  for (const [key, block] of buckets) {
    out.push({ key, label: key, qs: block });
  }
  return out;
}
