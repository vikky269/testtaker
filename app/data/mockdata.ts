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
}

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
    onStart: () => console.log("Started PSAT"),
  },
  {
    id: "shsat",
    imageSrc: "/imtwo.png",
    title: "SHSAT",
    level: "",
    category: "ELA & Math",
    description:
      "NYC Specialized High School Admissions Test readiness — ELA then Math, drawn from a larger pool.",
    time: "75 min",
    questions: 100,
    onStart: () => console.log("Started SHSAT"),
  },
  {
    id: "sat",
    imageSrc: "/sat1.png",
    title: "SAT",
    level: "Grade 11",
    category: "Maths, ELA",
    description:
      "SAT readiness diagnostic — Reading & Writing plus Math in two timed sections with a readiness band on finish.",
    time: "45 min",
    questions: 20,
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
    onStart: () => console.log("Started GED"),
  },
  {
    id: "state-test",
    imageSrc: "/image.png",
    title: "STATE TEST",
    level: "",
    category: "Maths",
    description:
      "State-level practice by state and grade — quick timed sets for classroom and at-home prep.",
    time: "20 min",
    questions: 20,
    onStart: () => console.log("Started Math Basics"),
  },
  {
    id: "njgpa",
    imageSrc: "/imseven.png",
    title: "NJGPA",
    level: "Grade 8",
    category: "Algebra",
    description:
      "New Jersey Graduation Proficiency Assessment style Algebra practice for Grade 8.",
    time: "40 min",
    questions: 20,
    onStart: () => console.log("Started Algebra Intro"),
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
    onStart: () => console.log("Started UK Quiz Assessment"),
  },
];
