/**
 * Group stored bank-exam questions into review sections.
 * Always preserves every question from a full mock (no slice-to-20 truncation).
 */

export type ReviewQuestion = {
  id?: string;
  question: string;
  options?: string[];
  correctAnswer?: string;
  answer?: string;
  solution?: string;
  section?: string;
  subject?: string;
  domain?: string;
  topic?: string;
  passage?: string;
  figureUrl?: string;
  figureAlt?: string;
  [key: string]: unknown;
};

export type ReviewSection = {
  key: string;
  label: string;
  qs: ReviewQuestion[];
};

const GED_ORDER = ["math", "rla", "science", "social"] as const;
const GED_LABELS: Record<string, string> = {
  math: "Mathematical Reasoning",
  rla: "Reasoning Through Language Arts",
  science: "Science",
  social: "Social Studies",
};

const PSAT_SAT_ORDER = ["rw1", "rw2", "math1", "math2", "rw", "math"] as const;
const PSAT_SAT_LABELS: Record<string, string> = {
  rw1: "Reading & Writing — Module 1",
  rw2: "Reading & Writing — Module 2",
  math1: "Math — Module 1",
  math2: "Math — Module 2",
  rw: "Reading & Writing",
  math: "Mathematics",
};

const SSAT_ORDER = [
  "quant1",
  "quantitative",
  "reading",
  "verbal",
  "quant2",
  "writing",
] as const;
const SSAT_LABELS: Record<string, string> = {
  quant1: "Quantitative — Section 1",
  quant2: "Quantitative — Section 2",
  quantitative: "Quantitative",
  reading: "Reading",
  verbal: "Verbal",
  writing: "Writing Sample",
};

const SHSAT_ORDER = ["ela", "math"] as const;
const SHSAT_LABELS: Record<string, string> = {
  ela: "English Language Arts",
  math: "Mathematics",
};

function sectionOf(q: ReviewQuestion): string {
  return String(q.section || q.subject || "")
    .trim()
    .toLowerCase();
}

/** Build ordered sections from tagged questions; append any leftovers. */
export function groupBySectionKeys(
  questions: ReviewQuestion[],
  order: readonly string[],
  labels: Record<string, string>
): ReviewSection[] {
  const qs = questions ?? [];
  if (!qs.length) return [];

  const tagged = qs.some((q) => sectionOf(q));
  if (!tagged) {
    return [{ key: "all", label: "All questions", qs }];
  }

  const claimed = new Set<ReviewQuestion>();
  const out: ReviewSection[] = [];

  for (const key of order) {
    const bucket = qs.filter((q) => sectionOf(q) === key);
    if (!bucket.length) continue;
    bucket.forEach((q) => claimed.add(q));
    out.push({
      key,
      label: labels[key] || key,
      qs: bucket,
    });
  }

  const leftovers = qs.filter((q) => !claimed.has(q));
  if (leftovers.length) {
    // Preserve unknown section labels when possible
    const byUnknown = new Map<string, ReviewQuestion[]>();
    for (const q of leftovers) {
      const k = sectionOf(q) || "other";
      if (!byUnknown.has(k)) byUnknown.set(k, []);
      byUnknown.get(k)!.push(q);
    }
    for (const [k, bucket] of byUnknown) {
      out.push({
        key: k,
        label: labels[k] || (k === "other" ? "Additional questions" : k),
        qs: bucket,
      });
    }
  }

  return out;
}

/** Legacy PSAT/SAT full mocks saved without `section` tags (ordered rw1→math2). */
function legacyPsatSatModules(qs: ReviewQuestion[]): ReviewSection[] | null {
  if (qs.some((q) => sectionOf(q))) return null;
  if (qs.length < 90) return null;
  const bounds = [
    { key: "rw1", label: PSAT_SAT_LABELS.rw1, start: 0, end: 27 },
    { key: "rw2", label: PSAT_SAT_LABELS.rw2, start: 27, end: 54 },
    { key: "math1", label: PSAT_SAT_LABELS.math1, start: 54, end: 76 },
    { key: "math2", label: PSAT_SAT_LABELS.math2, start: 76, end: qs.length },
  ];
  return bounds
    .map((b) => ({
      key: b.key,
      label: b.label,
      qs: qs.slice(b.start, b.end),
    }))
    .filter((s) => s.qs.length);
}

export function bankReviewSections(
  testType: string | null | undefined,
  questions: ReviewQuestion[]
): ReviewSection[] {
  const type = String(testType || "").toLowerCase();
  const qs = questions ?? [];

  if (type === "ged") return groupBySectionKeys(qs, GED_ORDER, GED_LABELS);
  if (type === "psat" || type === "sat") {
    const legacy = legacyPsatSatModules(qs);
    if (legacy?.length) return legacy;
    return groupBySectionKeys(qs, PSAT_SAT_ORDER, PSAT_SAT_LABELS);
  }
  if (type === "ssat") return groupBySectionKeys(qs, SSAT_ORDER, SSAT_LABELS);
  if (type === "shsat") return groupBySectionKeys(qs, SHSAT_ORDER, SHSAT_LABELS);

  // Generic grade quizzes — prefer subject tags, else one block with everything
  const bySubject = groupBySectionKeys(
    qs,
    ["math", "ela", "science", "reading", "social"],
    {
      math: "Mathematics",
      ela: "ELA",
      science: "Science",
      reading: "Reading",
      social: "Social Studies",
    }
  );
  return bySubject;
}

export function studentAnswerForReview(
  q: ReviewQuestion,
  answers: Record<string, string> | null | undefined
): string | undefined {
  if (!answers) return undefined;
  if (q.id != null && answers[q.id] != null && answers[q.id] !== "") {
    return answers[q.id];
  }
  if (answers[q.question] != null && answers[q.question] !== "") {
    return answers[q.question];
  }
  return undefined;
}

export function isReviewAnswerCorrect(
  q: ReviewQuestion,
  answers: Record<string, string> | null | undefined
): boolean {
  const raw = studentAnswerForReview(q, answers);
  if (raw == null || raw === "") return false;
  const want = q.correctAnswer || q.answer;
  if (!want) return false;

  let given = String(raw);
  if (/^[A-D]$/i.test(given.trim()) && q.options?.length) {
    const L = given.trim().toUpperCase();
    const opt = q.options.find(
      (o) => o === L || o.startsWith(`${L}.`) || o.startsWith(`${L} `)
    );
    if (opt) {
      given =
        opt.startsWith(`${L}.`) || opt.startsWith(`${L} `) ? opt : `${L}. ${opt}`;
    }
  }

  const givenLetter = given.trim().match(/^([A-D])\b/i)?.[1]?.toUpperCase();
  const wantLetter = String(want).trim().match(/^([A-D])\b/i)?.[1]?.toUpperCase();
  if (givenLetter && wantLetter) return givenLetter === wantLetter;

  return (
    given === want ||
    given.startsWith(`${want}.`) ||
    String(want).startsWith(`${given}.`)
  );
}
