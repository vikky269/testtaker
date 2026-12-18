export type AssessmentCategoryId =
  | "all"
  | "state"
  | "college"
  | "specialized"
  | "hse"
  | "ap"
  | "diagnostics";

export interface QuizCardProps {
  id: string;
  imageSrc: string;
  title: string;
  level: string;
  category: string;
  description: string;
  time: string;
  questions: number;
  onStart: () => void;
  /** Home category filter bucket */
  filterCategory: AssessmentCategoryId;
  /** When true, card shows Coming soon instead of Start Quiz */
  comingSoon?: boolean;
  /** Button label override (e.g. Choose test) */
  ctaLabel?: string;
}

export const ASSESSMENT_CATEGORIES: { id: AssessmentCategoryId; label: string }[] = [
  { id: "all", label: "All tests" },
  { id: "state", label: "State Assessments" },
  { id: "college", label: "College Admissions" },
  { id: "specialized", label: "Specialized School Admissions" },
  { id: "hse", label: "High School Equivalency" },
  { id: "ap", label: "Advanced Placement" },
  { id: "diagnostics", label: "Admission Diagnostic Test" },
];

export const quizData: QuizCardProps[] = [
  {
    id: "ssat",
    imageSrc: "/imone.png",
    title: "SSAT",
    level: "Elementary · Middle · Upper",
    category: "Quant · Reading · Verbal",
    description:
      "Practice or timed Mock by level. Full Mock mirrors official scored sections (Elementary 88 Q · Middle/Upper 150 Q) plus an unscored writing sample.",
    time: "up to ~2h 40m",
    questions: 150,
    filterCategory: "specialized",
    onStart: () => console.log("Started SSAT"),
  },
  {
    id: "psat",
    imageSrc: "/imsix.png",
    title: "PSAT",
    level: "8/9 · 10 · NMSQT",
    category: "Reading & Math",
    description:
      "Practice or timed Mock by level. Full Mock mirrors digital PSAT: 98 MCQs across R&W and Math modules (2h 14m).",
    time: "up to 2h 14m",
    questions: 98,
    filterCategory: "college",
    onStart: () => console.log("Started PSAT"),
  },
  {
    id: "shsat",
    imageSrc: "/imtwo.png",
    title: "SHSAT",
    level: "Grade 8 / 9",
    category: "ELA & Math",
    description:
      "NYC Specialized High School Admissions Test — practice or Full Mock (50 ELA + 50 Math, 90 min each).",
    time: "180 min",
    questions: 100,
    filterCategory: "specialized",
    onStart: () => console.log("Started SHSAT"),
  },
  {
    id: "sat",
    imageSrc: "/sat1.png",
    title: "SAT",
    level: "Digital SAT",
    category: "Reading & Writing · Math",
    description:
      "Practice or timed Mock. Full Mock mirrors digital SAT: 98 MCQs across R&W and Math modules (2h 14m).",
    time: "up to 2h 14m",
    questions: 98,
    filterCategory: "college",
    onStart: () => console.log("Started SAT"),
  },
  {
    id: "ged",
    imageSrc: "/imseven.png",
    title: "GED",
    level: "Adult / GED",
    category: "Math, RLA, Science & Social Studies",
    description:
      "Diagnostic, Practice, or Mock GED (MCQ). Cover Math, RLA, Science, and Social Studies with official-style timing on mocks.",
    time: "up to ~3 hrs",
    questions: 80,
    filterCategory: "hse",
    onStart: () => console.log("Started GED"),
  },
  {
    id: "state-assessments",
    imageSrc: "/image.png",
    title: "State Assessments",
    level: "NY · NJ · MD · OH · GA · TX",
    category: "Grades 3–8 & High School",
    description:
      "Choose your state, grade or course, then practise by subject. Coverage varies by test across six states.",
    time: "Time varies",
    questions: 0,
    filterCategory: "state",
    ctaLabel: "Choose state",
    onStart: () => console.log("Opened State Assessments"),
  },
  {
    id: "ap-coming-soon",
    imageSrc: "/imseven.png",
    title: "Advanced Placement",
    level: "AP courses",
    category: "Coming soon",
    description:
      "AP practice banks are being prepared. Check back once published courses are available.",
    time: "—",
    questions: 0,
    filterCategory: "ap",
    comingSoon: true,
    ctaLabel: "Coming soon",
    onStart: () => {},
  },
  {
    id: "quiz-assessment",
    imageSrc: "/imseven.png",
    title: "US QUIZ ASSESSMENT",
    level: "K–12",
    category: "Maths, Science and ELA",
    description:
      "Grade-by-grade US quiz — Maths, then ELA, then Science where available, with a skill summary at the end.",
    time: "30 min",
    questions: 30,
    filterCategory: "diagnostics",
    onStart: () => console.log("Started US Quiz Assessment"),
  },
  {
    id: "uk-quiz-assessment",
    imageSrc: "/imfour.png",
    title: "UK QUIZ ASSESSMENT",
    level: "Year 1–11",
    category: "Maths, Science and ELA",
    description:
      "UK year-group assessment in the same Maths → ELA → Science flow as the US quizzes.",
    time: "30 min",
    questions: 30,
    filterCategory: "diagnostics",
    onStart: () => console.log("Started UK Quiz Assessment"),
  },
];
