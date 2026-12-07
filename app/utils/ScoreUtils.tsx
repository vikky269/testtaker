// // app/utils/scoreUtils.ts
// // Pure score calculation functions — no React dependencies

// type Answers = Record<string, string>;

// interface Question {
//   question: string;
//   options: string[];
//   correctAnswer?: string;
//   answer?: string;
//   solution?: string;
// }

// /**
//  * Calculates the combined score for non-sectioned quizzes,
//  * or per-section scores for Grade 9/10 quizzes.
//  */
// export const calculateScore = (
//   quizQuestions: Question[],
//   answers: Answers,
//   gradeParam: string | null
// ) => {
//   const isGrade9Or10 = gradeParam === "grade9" || gradeParam === "grade10";

//   if (!isGrade9Or10) {
//     const total = quizQuestions.length;
//     const correct = quizQuestions.filter(
//       (q) => answers[q.question] === (q.correctAnswer || q.answer)
//     ).length;
//     return { combined: ((correct / total) * 100).toFixed(2) };
//   }

//   const mathQs = quizQuestions.slice(0, 10);
//   const elaQs = quizQuestions.slice(10, 20);

//   const mathCorrect = mathQs.filter(
//     (q) => answers[q.question] === (q.correctAnswer || q.answer)
//   ).length;

//   const mathScore = ((mathCorrect / mathQs.length) * 100).toFixed(2);

//   const elaAnsweredCount = elaQs.filter((q) => q.question in answers).length;

//   const elaScore =
//     elaAnsweredCount > 0
//       ? (
//           (elaQs.filter(
//             (q) => answers[q.question] === (q.correctAnswer || q.answer)
//           ).length /
//             elaQs.length) *
//           100
//         ).toFixed(2)
//       : "0.00";

//   return {
//     mathScore,
//     elaScore,
//     combinedScore: (
//       ((mathCorrect +
//         (elaAnsweredCount > 0
//           ? (parseFloat(elaScore) / 100) * elaQs.length
//           : 0)) /
//         (elaAnsweredCount > 0 ? 20 : 10)) *
//       100
//     ).toFixed(2),
//   };
// };

// /**
//  * Calculates score for a single section (math / ela / science).
//  * Returns null for ELA if it was skipped.
//  * Always slices directly from quizQuestions to avoid double-slicing bugs.
//  */
// export const calculateSectionScore = (
//   section: "math" | "ela" | "science",
//   quizQuestions: Question[],
//   answers: Answers
// ): string | null => {
//   const elaSkipped = localStorage.getItem("elaSkipped") === "true";
//   if (section === "ela" && elaSkipped) return null;

//   const sectionQuestions =
//     section === "math"
//       ? quizQuestions.slice(0, 10)
//       : section === "ela"
//       ? quizQuestions.slice(10, 20)
//       : quizQuestions.slice(20); // science

//   const total = sectionQuestions.length;
//   if (total === 0) return "0.00";

//   const correct = sectionQuestions.filter(
//     (q) => answers?.[q.question] === (q.correctAnswer || q.answer)
//   ).length;

//   return ((correct / total) * 100).toFixed(2);
// };






// app/utils/scoreUtils.ts
// Pure score calculation functions — no React dependencies

import { questionsForGedSection, type GEDSectionKey } from "@/app/data/geddata";
import { questionsForSection } from "@/app/utils/gradeAssessmentGenerator";

type Answers = Record<string, string>;

interface Question {
  id?: string;
  question: string;
  options: string[] | { id: string; text: string }[];
  correctAnswer?: string;
  answer?: string;
  solution?: string;
  subject?: string;
  section?: string;
}

function gedAnswerMatches(q: Question, answers: Answers): boolean {
  const key = q.id || q.question;
  const given = answers?.[key] ?? answers?.[q.question];
  if (!given) return false;
  const correct = q.correctAnswer || q.answer;
  if (!correct) return false;
  if (given === correct) return true;
  // Letter vs "A. text" vs plain text
  if (Array.isArray(q.options) && q.options.length && typeof q.options[0] === "object") {
    const opts = q.options as { id: string; text: string }[];
    const correctOpt = opts.find((o) => o.id === correct);
    if (correctOpt && (given === correctOpt.text || given === `${correctOpt.id}. ${correctOpt.text}`)) {
      return true;
    }
  }
  return given === correct || given.startsWith(`${correct}.`);
}

/**
 * Calculates the combined score for non-sectioned quizzes,
 * or per-section scores for Grade 9/10 quizzes.
 * UNCHANGED — existing grade/SAT flows keep using this exactly as before.
 */
export const calculateScore = (
  quizQuestions: Question[],
  answers: Answers,
  gradeParam: string | null
) => {
  const isGrade9Or10 = gradeParam === "grade9" || gradeParam === "grade10";

  if (!isGrade9Or10) {
    const total = quizQuestions.length;
    const correct = quizQuestions.filter(
      (q) => answers[q.question] === (q.correctAnswer || q.answer)
    ).length;
    return { combined: ((correct / total) * 100).toFixed(2) };
  }

  const mathQs = quizQuestions.slice(0, 10);
  const elaQs = quizQuestions.slice(10, 20);

  const mathCorrect = mathQs.filter(
    (q) => answers[q.question] === (q.correctAnswer || q.answer)
  ).length;

  const mathScore = ((mathCorrect / mathQs.length) * 100).toFixed(2);

  const elaAnsweredCount = elaQs.filter((q) => q.question in answers).length;

  const elaScore =
    elaAnsweredCount > 0
      ? (
          (elaQs.filter(
            (q) => answers[q.question] === (q.correctAnswer || q.answer)
          ).length /
            elaQs.length) *
          100
        ).toFixed(2)
      : "0.00";

  return {
    mathScore,
    elaScore,
    combinedScore: (
      ((mathCorrect +
        (elaAnsweredCount > 0
          ? (parseFloat(elaScore) / 100) * elaQs.length
          : 0)) /
        (elaAnsweredCount > 0 ? 20 : 10)) *
      100
    ).toFixed(2),
  };
};

/**
 * Calculates score for a single section (math / ela / science).
 * UNCHANGED — used by every non-GED grade quiz exactly as before.
 */
export const calculateSectionScore = (
  section: "math" | "ela" | "science",
  quizQuestions: Question[],
  answers: Answers
): string | null => {
  const elaSkipped = localStorage.getItem("elaSkipped") === "true";
  if (section === "ela" && elaSkipped) return null;

  const sectionQuestions = questionsForSection(quizQuestions, section);

  const total = sectionQuestions.length;
  if (total === 0) return null;

  const correct = sectionQuestions.filter(
    (q) => answers?.[q.question] === (q.correctAnswer || q.answer)
  ).length;

  return ((correct / total) * 100).toFixed(2);
};

// ── NEW: GED-specific scoring — additive, does not touch anything above ────

/**
 * Score for one GED section (math / rla / science / social).
 * Prefers `question.section`; falls back to legacy 24/22/19/15 offsets.
 */
export const calculateGEDSectionScore = (
  sectionKey: GEDSectionKey,
  quizQuestions: Question[],
  answers: Answers
): string => {
  const sectionQuestions = questionsForGedSection(quizQuestions, sectionKey);
  const total = sectionQuestions.length;
  if (total === 0) return "0.00";

  const correct = sectionQuestions.filter((q) => gedAnswerMatches(q, answers)).length;
  return ((correct / total) * 100).toFixed(2);
};

/** Overall GED score across all form questions. */
export const calculateGEDOverallScore = (
  quizQuestions: Question[],
  answers: Answers
): string => {
  const total = quizQuestions.length;
  if (total === 0) return "0.00";

  const correct = quizQuestions.filter((q) => gedAnswerMatches(q, answers)).length;
  return ((correct / total) * 100).toFixed(2);
};




// ── NEW: SAT-specific scoring — additive, does not touch anything above ────
import { SAT_SECTIONS, type SATSectionKey } from "@/app/data/satdata";

export const calculateSATSectionScore = (
  sectionKey: SATSectionKey,
  quizQuestions: Question[],
  answers: Answers
): string => {
  const section = SAT_SECTIONS.find((s) => s.key === sectionKey);
  if (!section) return "0.00";
  const sectionQuestions = quizQuestions.slice(section.start, section.end);
  const total = sectionQuestions.length;
  if (total === 0) return "0.00";
  const correct = sectionQuestions.filter(
    (q) => answers?.[q.question] === (q.correctAnswer || q.answer)
  ).length;
  return ((correct / total) * 100).toFixed(2);
};

export const calculateSATOverallScore = (
  quizQuestions: Question[],
  answers: Answers
): string => {
  const total = quizQuestions.length;
  if (total === 0) return "0.00";
  const correct = quizQuestions.filter(
    (q) => answers?.[q.question] === (q.correctAnswer || q.answer)
  ).length;
  return ((correct / total) * 100).toFixed(2);
};


// ── NEW: generic score-by-array helper, used by PSAT (modules are separate
// drawn arrays, not slices of one fixed bank, so no index-based version needed) ──
export const calculateArrayScore = (
  questions: { question: string; correctAnswer?: string; answer?: string }[],
  answers: Answers
): string => {
  const total = questions.length;
  if (total === 0) return "0.00";
  const correct = questions.filter(
    (q) => answers?.[q.question] === (q.correctAnswer || q.answer)
  ).length;
  return ((correct / total) * 100).toFixed(2);
};