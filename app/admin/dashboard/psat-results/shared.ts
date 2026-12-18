import { PSAT_SECTIONS, MODULE_TITLE } from '@/app/data/pSatconfig';
import { SECTION_LABELS } from '@/lib/psat/types';

export interface PsatSubmission {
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
  overall_score: number | null;
  durations: any;
}

export function submissionMode(sub: PsatSubmission): 'diagnostic' | 'practice' | 'mock' {
  const raw = sub.durations?.assessment_mode || sub.durations?.mode;
  if (raw === 'practice') return 'practice';
  if (raw === 'diagnostic') return 'diagnostic';
  return 'mock';
}

export function modeLabel(sub: PsatSubmission): string {
  const mode = submissionMode(sub);
  if (mode === 'practice') return 'Practice';
  if (mode === 'diagnostic') return 'Diagnostic';
  const scope = sub.durations?.mock_scope;
  if (scope === 'full') return 'Full Mock';
  if (scope === 'single') return 'Mock';
  const qCount = sub.questions?.length ?? 0;
  return qCount >= 90 ? 'Full Mock' : 'Mock';
}

export function levelLabel(sub: PsatSubmission): string {
  const level = sub.durations?.level;
  if (level === 'psat_8_9') return '8/9';
  if (level === 'psat_10') return '10';
  if (level === 'psat_nmsqt') return 'NMSQT';
  return '';
}

export function subjectTaken(sub: PsatSubmission, kind: 'math' | 'rw'): boolean {
  const qs = sub.questions ?? [];
  if (
    qs.some((q) => {
      const s = q.section || '';
      return kind === 'math'
        ? s === 'math' || s === 'math1' || s === 'math2'
        : s === 'rw' || s === 'rw1' || s === 'rw2';
    })
  ) {
    return true;
  }
  if (!qs.some((q) => q.section) && (qs.length ?? 0) >= 90) return true;
  return false;
}

export function fmtSubjectScore(
  sub: PsatSubmission,
  kind: 'math' | 'rw',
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
 * Prefer question id — many PSAT R&W stems are identical, so stem-keyed answers collide.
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
  sub: PsatSubmission
): { key: string; label: string; qs: PsatSubmission['questions'] }[] {
  const qs = sub.questions ?? [];
  const hasSections = qs.some((q) => q.section);
  if (!hasSections) {
    return PSAT_SECTIONS.map((sec) => ({
      key: sec.key,
      label: sec.label,
      qs: qs.slice(sec.start, sec.end),
    })).filter((b) => b.qs.length > 0);
  }

  const order = ['rw1', 'rw2', 'math1', 'math2', 'rw', 'math'];
  const buckets = new Map<string, PsatSubmission['questions']>();
  for (const q of qs) {
    const key = q.section || 'other';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(q);
  }

  const out: { key: string; label: string; qs: PsatSubmission['questions'] }[] = [];
  for (const key of order) {
    const block = buckets.get(key);
    if (!block?.length) continue;
    out.push({
      key,
      label:
        (SECTION_LABELS as Record<string, string>)[key] ||
        (MODULE_TITLE as Record<string, string>)[key] ||
        key,
      qs: block,
    });
    buckets.delete(key);
  }
  for (const [key, block] of buckets) {
    out.push({ key, label: key, qs: block });
  }
  return out;
}
