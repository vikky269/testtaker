// UI upgraded: polished cards, modal redesign, full mobile responsiveness

"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock, FileText, Star, Lock, ChevronRight, X } from "lucide-react";
import { quizData, QuizCardProps } from "../../data/mockdata";
import { Lato } from "next/font/google";
import { FaChild, FaSchool, FaGraduationCap, FaBook } from "react-icons/fa";
import { beginFreshAssessment, hasUkBanksReady } from "@/app/utils/gradeAssessmentGenerator";


const lato = Lato({ subsets: ["latin"], variable: "--font-lato", weight: ["400", "700"] });

const quizassesmentOptions = [
  "Pre-K", "Kindergarten", "1st Grade", "2nd Grade", "3rd Grade", "4th Grade",
  "5th Grade", "6th Grade", "7th Grade", "8th Grade", "9th Grade", "10th Grade",
  "11th Grade", "12th Grade", "ALGEBRA 1", "GEOMETRY", "ALGEBRA 2", "SAT",
];
const ukYearOptions = [
  "Year 1", "Year 2", "Year 3", "Year 4", "Year 5", "Year 6",
  "Year 7", "Year 8", "Year 9", "Year 10", "Year 11",
];

function generatePasscode(grade: string): string {
  let normalized = grade.toLowerCase().trim().replace(/\s+/g, "-");
  const ukYear = normalized.match(/^year-(\d+)$/);
  if (ukYear) return `SMUK${ukYear[1]}`;
  if (normalized === "algebra-1")  return "SMTTA1";
  if (normalized === "algebra-2")  return "SMTTA2";
  if (normalized === "kindergarten") return "SMTTK";
  if (normalized === "pre-k")      return "SMTTPK";
  if (normalized === "sat")        return "SMZSAT";
  if (normalized === "ssat")       return "SMZSSAT";
  if (normalized === "ged")        return "SMZGED";
  if (normalized === "psat")       return "SMZPSAT";
  if (normalized === "shsat")      return "SMZSHSAT";
  if (normalized === "geometry")   return "SMTTG";
  const match = normalized.match(/(\d+)/);
  return match ? `SMTT${match[1]}` : "";
}

function getGradeIcon(grade: string) {
  const g = grade.toLowerCase();
  if (g.includes("pre") || g.includes("1st") || g.includes("2nd") || g === "year 1" || g === "year 2")
    return <FaChild className="text-base" />;
  if (
    g.includes("6th") || g.includes("7th") || g.includes("8th") ||
    g === "year 6" || g === "year 7" || g === "year 8"
  )
    return <FaSchool className="text-base" />;
  if (
    g.includes("9th") || g.includes("10th") || g.includes("11th") || g.includes("12th") ||
    g === "year 9" || g === "year 10" || g === "year 11"
  )
    return <FaGraduationCap className="text-base" />;
  return <FaBook className="text-base" />;
}

const DIFFICULTY_COLOR: Record<string, string> = {
  Easy:   "bg-green-100 text-green-700",
  Medium: "bg-amber-100 text-amber-700",
  Hard:   "bg-red-100 text-red-700",
};

// ── Quiz Card ────────────────────────────────────────────────
function QuizCard({
  id,
  imageSrc,
  title,
  level,
  category,
  description,
  time,
  questions,
  comingSoon = false,
  ctaLabel,
}: QuizCardProps) {
  const [selectedTest, setSelectedTest]     = useState<string | null>(null);
  const [isQuizAssessment, setIsQuizAssessment] = useState(false);
  const [isUkQuizAssessment, setIsUkQuizAssessment] = useState(false);
  const [selectedGrade, setSelectedGrade]   = useState<string | null>(null);
  const [showApComingSoon, setShowApComingSoon] = useState(false);
  const [step, setStep]                     = useState<1 | 2 | 3>(1);
  const [passcodeInput, setPasscodeInput]   = useState("");
  const [passcodeError, setPasscodeError]   = useState("");
  const [showGedIntro, setShowGedIntro] = useState(false);
  const [gedMode, setGedMode] = useState<"diagnostic" | "practice" | "mock">("diagnostic");
  const [gedConfigStep, setGedConfigStep] = useState<"mode" | "config">("mode");
  const [gedPracticeSection, setGedPracticeSection] = useState<"math" | "rla" | "science" | "social">("math");
  const [gedPracticeCount, setGedPracticeCount] = useState(20);
  const [gedPracticeTimed, setGedPracticeTimed] = useState(true);
  const [gedPracticeDifficulty, setGedPracticeDifficulty] = useState<"all" | "easy" | "intermediate" | "hard">("all");
  const [gedMockSection, setGedMockSection] = useState<"all" | "math" | "rla" | "science" | "social">("all");
  const [gedLaunchQuery, setGedLaunchQuery] = useState("");
  const [showPSatIntro, setShowPSatIntro] = useState(false);
  const [psatMode, setPsatMode] = useState<"practice" | "mock" | "diagnostic">("mock");
  const [psatConfigStep, setPsatConfigStep] = useState<"mode" | "config">("mode");
  const [psatLevel, setPsatLevel] = useState<"psat_8_9" | "psat_10" | "psat_nmsqt">("psat_10");
  const [psatPracticeSubject, setPsatPracticeSubject] = useState<"math" | "rw">("math");
  const [psatPracticeCount, setPsatPracticeCount] = useState(20);
  const [psatPracticeTimed, setPsatPracticeTimed] = useState(true);
  const [psatPracticeDifficulty, setPsatPracticeDifficulty] = useState<"all" | "easy" | "intermediate" | "hard">("all");
  const [psatMockScope, setPsatMockScope] = useState<"full" | "math" | "rw">("full");
  const [psatLaunchQuery, setPsatLaunchQuery] = useState("");
  const [showSsatIntro, setShowSsatIntro] = useState(false);
  const [ssatMode, setSsatMode] = useState<"practice" | "mock" | "diagnostic">("mock");
  const [ssatConfigStep, setSsatConfigStep] = useState<"mode" | "config">("mode");
  const [ssatLevel, setSsatLevel] = useState<"elementary_3" | "elementary_4" | "middle" | "upper">("middle");
  const [ssatPracticeSubject, setSsatPracticeSubject] = useState<"quantitative" | "reading" | "verbal">("quantitative");
  const [ssatPracticeCount, setSsatPracticeCount] = useState(20);
  const [ssatPracticeTimed, setSsatPracticeTimed] = useState(true);
  const [ssatPracticeDifficulty, setSsatPracticeDifficulty] = useState<"all" | "easy" | "intermediate" | "hard">("all");
  const [ssatMockScope, setSsatMockScope] = useState<"full" | "quantitative" | "reading" | "verbal">("full");
  const [ssatLaunchQuery, setSsatLaunchQuery] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [showShsatIntro, setShowShsatIntro] = useState(false);
  const [shsatMode, setShsatMode] = useState<"practice" | "mock" | "diagnostic">("mock");
  const [shsatConfigStep, setShsatConfigStep] = useState<"mode" | "config">("mode");
  const [shsatLevel, setShsatLevel] = useState<"grade_8" | "grade_9">("grade_8");
  const [shsatPracticeSubject, setShsatPracticeSubject] = useState<"math" | "ela">("math");
  const [shsatPracticeCount, setShsatPracticeCount] = useState(20);
  const [shsatPracticeTimed, setShsatPracticeTimed] = useState(true);
  const [shsatPracticeDifficulty, setShsatPracticeDifficulty] = useState<"all" | "easy" | "intermediate" | "hard">("all");
  const [shsatMockScope, setShsatMockScope] = useState<"full" | "math" | "ela">("full");
  const [shsatStartSubject, setShsatStartSubject] = useState<"ela" | "math">("ela");
  const [shsatLaunchQuery, setShsatLaunchQuery] = useState("");
  const [showSatIntro, setShowSatIntro] = useState(false);
  const [satMode, setSatMode] = useState<"practice" | "mock" | "diagnostic">("mock");
  const [satConfigStep, setSatConfigStep] = useState<"mode" | "config">("mode");
  const [satPracticeSubject, setSatPracticeSubject] = useState<"math" | "rw">("math");
  const [satPracticeCount, setSatPracticeCount] = useState(20);
  const [satPracticeTimed, setSatPracticeTimed] = useState(true);
  const [satPracticeDifficulty, setSatPracticeDifficulty] = useState<"all" | "easy" | "intermediate" | "hard">("all");
  const [satMockScope, setSatMockScope] = useState<"full" | "math" | "rw">("full");
  const [satLaunchQuery, setSatLaunchQuery] = useState("");
  const [showUkComingSoon, setShowUkComingSoon] = useState(false);
  const router = useRouter();

  const buildGedLaunchQuery = () => {
    if (gedMode === "practice") {
      const diffs =
        gedPracticeDifficulty === "all" ? "" : `&difficulties=${gedPracticeDifficulty}`;
      return `?mode=practice&section=${gedPracticeSection}&count=${gedPracticeCount}&timed=${gedPracticeTimed ? "1" : "0"}${diffs}&fresh=1`;
    }
    if (gedMode === "mock") {
      return `?mode=mock&section=${gedMockSection}&fresh=1`;
    }
    return `?mode=diagnostic&fresh=1`;
  };

  const buildPsatLaunchQuery = () => {
    if (psatMode === "practice") {
      const diffs =
        psatPracticeDifficulty === "all" ? "" : `&difficulties=${psatPracticeDifficulty}`;
      return `?mode=practice&level=${psatLevel}&subject=${psatPracticeSubject}&count=${psatPracticeCount}&timed=${psatPracticeTimed ? "1" : "0"}${diffs}&fresh=1`;
    }
    if (psatMode === "diagnostic") {
      return `?mode=diagnostic&level=${psatLevel}&fresh=1`;
    }
    return `?mode=mock&level=${psatLevel}&scope=${psatMockScope}&fresh=1`;
  };

  const buildSsatLaunchQuery = () => {
    if (ssatMode === "practice") {
      const diffs =
        ssatPracticeDifficulty === "all" ? "" : `&difficulties=${ssatPracticeDifficulty}`;
      return `?mode=practice&level=${ssatLevel}&subject=${ssatPracticeSubject}&count=${ssatPracticeCount}&timed=${ssatPracticeTimed ? "1" : "0"}${diffs}&fresh=1`;
    }
    if (ssatMode === "diagnostic") {
      return `?mode=diagnostic&level=${ssatLevel}&fresh=1`;
    }
    return `?mode=mock&level=${ssatLevel}&scope=${ssatMockScope}&writing=1&fresh=1`;
  };

  const buildShsatLaunchQuery = () => {
    if (shsatMode === "practice") {
      const diffs =
        shsatPracticeDifficulty === "all" ? "" : `&difficulties=${shsatPracticeDifficulty}`;
      return `?mode=practice&level=${shsatLevel}&subject=${shsatPracticeSubject}&count=${shsatPracticeCount}&timed=${shsatPracticeTimed ? "1" : "0"}${diffs}&fresh=1`;
    }
    if (shsatMode === "diagnostic") {
      return `?mode=diagnostic&level=${shsatLevel}&fresh=1`;
    }
    const start =
      shsatMockScope === "full" ? `&startSubject=${shsatStartSubject}` : "";
    return `?mode=mock&level=${shsatLevel}&scope=${shsatMockScope}${start}&fresh=1`;
  };

  const buildSatLaunchQuery = () => {
    if (satMode === "practice") {
      const diffs =
        satPracticeDifficulty === "all" ? "" : `&difficulties=${satPracticeDifficulty}`;
      return `?mode=practice&level=digital_sat&subject=${satPracticeSubject}&count=${satPracticeCount}&timed=${satPracticeTimed ? "1" : "0"}${diffs}&fresh=1`;
    }
    if (satMode === "diagnostic") {
      return `?mode=diagnostic&level=digital_sat&fresh=1`;
    }
    return `?mode=mock&level=digital_sat&scope=${satMockScope}&fresh=1`;
  };

  const gradePickerOptions = isUkQuizAssessment ? ukYearOptions : quizassesmentOptions;

  const handleTestClick = (testId: string) => {
    if (testId === "state-assessments" || testId === "state-test") {
      router.push("/assessments/state");
      return;
    }
    if (testId === "njgpa") {
      router.push("/assessments/state/nj/graduation");
      return;
    }
    if (testId === "ap-coming-soon" || comingSoon) {
      setShowApComingSoon(true);
      return;
    }
    if (testId === "quiz-assessment") {
      setIsQuizAssessment(true); setIsUkQuizAssessment(false); setStep(2);
    } else if (testId === "uk-quiz-assessment") {
      setIsUkQuizAssessment(true); setIsQuizAssessment(false); setStep(2);
    } else if (testId === "ssat") {
      setSelectedGrade("SSAT"); setShowSsatIntro(true); return;
    } else if (testId === "ged") {
      setSelectedGrade("GED"); setShowGedIntro(true); return;
    } else if (testId === "psat") {
      setSelectedGrade("PSAT"); setShowPSatIntro(true); return;
    } else if (testId === "shsat") {
      setSelectedGrade("SHSAT"); setShowShsatIntro(true); return;
    } else if (testId === "sat") {
      setSelectedGrade("SAT"); setShowSatIntro(true); return;
    } else {
      setIsQuizAssessment(false); setIsUkQuizAssessment(false);
    }
    setSelectedTest(testId);
  };

  const tryStartUkOrShowComingSoon = (gradeSlug: string) => {
    if (!hasUkBanksReady(gradeSlug)) {
      setShowUkComingSoon(true);
      return false;
    }
    beginFreshAssessment();
    router.push(`/quiz/uk-quiz-assessment?grade=${gradeSlug}`);
    return true;
  };

    const validatePasscodeAndStart = () => {
    if (!selectedGrade) return;
    const expected = generatePasscode(selectedGrade);
    if (passcodeInput.trim().toUpperCase() === expected) {
      if (selectedGrade === "SSAT") {
        router.push(`/quiz/ssat${ssatLaunchQuery || "?mode=mock&level=middle&scope=full&writing=1&fresh=1"}`);
        return;
      }
      if (selectedGrade === "GED") {
        router.push(`/quiz/ged${gedLaunchQuery || "?mode=diagnostic&fresh=1"}`);
        return;
      }
      if (selectedGrade === "PSAT") {
        router.push(`/quiz/psat${psatLaunchQuery || "?mode=mock&level=psat_10&scope=full&fresh=1"}`);
        return;
      }
      if (selectedGrade === "SHSAT") {
        router.push(
          `/quiz/shsat${shsatLaunchQuery || "?mode=mock&level=grade_8&scope=full&startSubject=ela&fresh=1"}`
        );
        return;
      }
      if (selectedGrade === "SAT") {
        router.push(
          `/quiz/sat${satLaunchQuery || "?mode=mock&level=digital_sat&scope=full&fresh=1"}`
        );
        return;
      }
      const gradeSlug = selectedGrade.toLowerCase().replace(/\s+/g, "-");
      if (isUkQuizAssessment) {
        tryStartUkOrShowComingSoon(gradeSlug);
        return;
      }
      if (isQuizAssessment) {
        beginFreshAssessment();
      }
      router.push(`/quiz/quiz-assessment?grade=${gradeSlug}`);
    } else {
      setPasscodeError("Incorrect passcode. Please try again.");
    }
  };

  const resetSelection = () => {
    setSelectedTest(null); setIsQuizAssessment(false); setIsUkQuizAssessment(false);
    setSelectedGrade(null);
    setPasscodeInput(""); setPasscodeError(""); setStep(1);
    setShowUkComingSoon(false);
    setShowApComingSoon(false);
  };

 // const diffCls = DIFFICULTY_COLOR[difficulty] ?? "bg-gray-100 text-gray-600";

  const startLabel = ctaLabel || (comingSoon ? "Coming soon" : "Start Quiz");

  return (
    <>
      {/* ── Card: face = title + CTA; hover/tap = details (programs-style) ── */}
      <div
        className="group relative cursor-pointer bg-white rounded-2xl overflow-hidden border border-gray-100 shadow-sm
                   hover:shadow-xl hover:border-[#7FB509]/40 hover:-translate-y-1
                   transition-all duration-300 ease-out flex flex-col min-h-[300px]"
        onClick={() => setDetailsOpen((v) => !v)}
        onMouseLeave={() => setDetailsOpen(false)}
      >
        {/* Cover image */}
        <div className="relative h-44 w-full overflow-hidden bg-gray-100">
          <Image
            src={imageSrc}
            alt={title}
            fill
            className="object-cover group-hover:scale-110 transition-transform duration-500 ease-out"
            priority
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/25 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300" />
        </div>

        {/* Card face */}
        <div className="flex flex-col flex-1 p-5 gap-4">
          <h3 className="text-base font-bold text-gray-900 leading-snug line-clamp-2">{title}</h3>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleTestClick(id);
            }}
            className={`mt-auto w-full flex items-center justify-center gap-2 py-2.5 text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer
              ${
                comingSoon
                  ? "border-2 border-gray-200 text-gray-500 bg-gray-50 hover:bg-gray-100"
                  : "border-2 border-[#7FB509] text-[#7FB509] hover:bg-[#7FB509] hover:text-white"
              }`}
          >
            {startLabel}
            {!comingSoon && <ChevronRight className="w-4 h-4" />}
          </button>
        </div>

        {/* Details overlay — hover (desktop) / tap (mobile) */}
        <div
          className={`absolute inset-0 bg-[#3a5a14]/[0.92] text-white p-5 flex flex-col
                      transition-all duration-300 ease-out
                      ${
                        detailsOpen
                          ? "opacity-100 translate-y-0 pointer-events-auto"
                          : "opacity-0 translate-y-3 pointer-events-none"
                      }
                      group-hover:opacity-100 group-hover:translate-y-0 group-hover:pointer-events-auto`}
        >
          <h3 className="text-base font-bold leading-snug mb-2">{title}</h3>

          {(level || category) && (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-white/70 mb-3">
              {level ? (
                <span className="inline-flex items-center gap-1">
                  <Star className="w-3 h-3 text-[#7FB509]" />
                  {level}
                </span>
              ) : null}
              {level && category ? <span className="text-white/30">·</span> : null}
              {category ? <span>{category}</span> : null}
            </div>
          )}

          {description ? (
            <p className="text-[12px] text-white/80 leading-relaxed mb-4 line-clamp-5">
              {description}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-3 text-[11px] text-white/65 mb-4">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#7FB509]" />
              {time}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#7FB509]" />
              {questions > 0 ? `${questions} Questions` : "Choose your set"}
            </span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleTestClick(id);
            }}
            className={`mt-auto w-full flex items-center justify-center gap-2 py-2.5 text-sm font-bold rounded-xl transition-all duration-200 cursor-pointer
              ${
                comingSoon
                  ? "bg-white/10 text-white/70 border border-white/20"
                  : "bg-[#7FB509] text-[#1a2e05] hover:bg-[#8fc61a]"
              }`}
          >
            {startLabel}
            {!comingSoon && <ChevronRight className="w-4 h-4" />}
          </button>
        </div>
      </div>



      {showGedIntro && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="bg-[#1a2e05] px-6 py-5 text-white">
              <p className="text-xs font-bold uppercase tracking-widest text-[#a3d926] mb-1">SmartMathz</p>
              <h2 className="text-xl font-bold">
                {gedConfigStep === "mode" ? "GED Assessment" : gedMode === "practice" ? "Practice setup" : gedMode === "mock" ? "Mock GED setup" : "Diagnostic"}
              </h2>
            </div>
            <div className="px-6 py-5">
              {gedConfigStep === "mode" ? (
                <>
                  <p className="text-sm text-gray-500 mb-4">Choose how you want to practice (MCQ only — no essay):</p>
                  <div className="space-y-2.5 mb-5">
                    {[
                      { id: "diagnostic" as const, title: "Diagnostic", desc: "80 questions across all 4 subjects · ~2 hours · feedback after submit" },
                      { id: "practice" as const, title: "Practice", desc: "10–50 questions in one subject · optional timer · feedback after each answer" },
                      { id: "mock" as const, title: "Mock GED", desc: "Full 4-subject mock or one subject · official-style timing (Math 46 / RLA 46 / Science 34 / Social 35)" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setGedMode(m.id)}
                        className={`w-full text-left rounded-xl px-4 py-3 border-2 transition-colors cursor-pointer ${
                          gedMode === m.id
                            ? "border-[#7FB509] bg-[#f0fce8]"
                            : "border-gray-100 bg-gray-50 hover:border-gray-200"
                        }`}
                      >
                        <p className="text-sm font-bold text-gray-900">{m.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{m.desc}</p>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => { setShowGedIntro(false); setGedConfigStep("mode"); }}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        if (gedMode === "diagnostic") {
                          const q = "?mode=diagnostic&fresh=1";
                          setGedLaunchQuery(q);
                          setShowGedIntro(false);
                          setStep(3);
                          setSelectedTest("ged");
                        } else {
                          setGedConfigStep("config");
                        }
                      }}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      Continue →
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {gedMode === "practice" && (
                    <div className="space-y-4 mb-5">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Subject</p>
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            ["math", "Math"],
                            ["rla", "RLA"],
                            ["science", "Science"],
                            ["social", "Social Studies"],
                          ] as const).map(([id, label]) => (
                            <button key={id} type="button" onClick={() => setGedPracticeSection(id)}
                              className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                                gedPracticeSection === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>{label}</button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Questions: {gedPracticeCount}</p>
                        <input type="range" min={10} max={50} step={5} value={gedPracticeCount}
                          onChange={(e) => setGedPracticeCount(Number(e.target.value))}
                          className="w-full accent-[#7FB509] cursor-pointer" />
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Difficulty</p>
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            ["all", "All"],
                            ["easy", "Easy"],
                            ["intermediate", "Intermediate"],
                            ["hard", "Hard"],
                          ] as const).map(([id, label]) => (
                            <button key={id} type="button" onClick={() => setGedPracticeDifficulty(id)}
                              className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                                gedPracticeDifficulty === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>{label}</button>
                          ))}
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                        <input type="checkbox" checked={gedPracticeTimed} onChange={(e) => setGedPracticeTimed(e.target.checked)}
                          className="accent-[#7FB509] w-4 h-4" />
                        Timed practice (~90s per question)
                      </label>
                    </div>
                  )}
                  {gedMode === "mock" && (
                    <div className="mb-5">
                      <p className="text-sm text-gray-500 mb-3">
                        Choose a full mock (all 4 subjects in order) or a single timed subject:
                      </p>
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setGedMockSection("all")}
                          className={`w-full text-left rounded-xl px-4 py-3 border-2 cursor-pointer ${
                            gedMockSection === "all" ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-semibold text-gray-800">Full Mock GED</span>
                            <span className="text-xs text-gray-400 whitespace-nowrap">161 Q · ~3 hrs 20 min</span>
                          </div>
                          <p className="text-xs text-gray-500 mt-1">
                            Math → RLA → Science → Social Studies. Finish one subject to unlock the next; submit after the last section.
                          </p>
                        </button>
                        {([
                          ["math", "Mathematical Reasoning", "46 Q · 50 min"],
                          ["rla", "RLA (MCQ only)", "46 Q · 60 min"],
                          ["science", "Science", "34 Q · 45 min"],
                          ["social", "Social Studies", "35 Q · 45 min"],
                        ] as const).map(([id, label, meta]) => (
                          <button key={id} type="button" onClick={() => setGedMockSection(id)}
                            className={`w-full flex items-center justify-between rounded-xl px-4 py-3 border-2 cursor-pointer ${
                              gedMockSection === id ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                            }`}>
                            <span className="text-sm font-semibold text-gray-800">{label}</span>
                            <span className="text-xs text-gray-400">{meta}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <button onClick={() => setGedConfigStep("mode")}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      Back
                    </button>
                    <button
                      onClick={() => {
                        const q = buildGedLaunchQuery();
                        setGedLaunchQuery(q);
                        setShowGedIntro(false);
                        setGedConfigStep("mode");
                        setStep(3);
                        setSelectedTest("ged");
                      }}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      I&apos;m Ready →
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}


      {showSsatIntro && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="bg-[#1a2e05] px-6 py-5 text-white">
              <p className="text-xs font-bold uppercase tracking-widest text-[#a3d926] mb-1">SmartMathz</p>
              <h2 className="text-xl font-bold">
                {ssatConfigStep === "mode"
                  ? "SSAT Assessment"
                  : ssatMode === "practice"
                    ? "Practice setup"
                    : ssatMode === "diagnostic"
                      ? "Diagnostic setup"
                      : "Mock SSAT setup"}
              </h2>
            </div>
            <div className="px-6 py-5">
              {ssatConfigStep === "mode" ? (
                <>
                  <p className="text-sm text-gray-500 mb-4">Choose how you want to practice (MCQ + optional writing):</p>
                  <div className="space-y-2.5 mb-5">
                    {[
                      { id: "diagnostic" as const, title: "Diagnostic", desc: "Shorter cross-subject readiness (~48 Q: Quant + Reading + Verbal) · timed · no writing sample" },
                      { id: "practice" as const, title: "Practice", desc: "10–50 questions in Quantitative, Reading, or Verbal · optional timer · feedback after each answer" },
                      { id: "mock" as const, title: "Mock SSAT", desc: "Full Mock by level (Elementary 88 Q / Middle–Upper 150 Q) or single subject · timed sections · writing sample" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSsatMode(m.id)}
                        className={`w-full text-left rounded-xl px-4 py-3 border-2 transition-colors cursor-pointer ${
                          ssatMode === m.id
                            ? "border-[#7FB509] bg-[#f0fce8]"
                            : "border-gray-100 bg-gray-50 hover:border-gray-200"
                        }`}
                      >
                        <p className="text-sm font-bold text-gray-900">{m.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{m.desc}</p>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => { setShowSsatIntro(false); setSsatConfigStep("mode"); }}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      Cancel
                    </button>
                    <button
                      onClick={() => setSsatConfigStep("config")}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      Continue →
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="mb-4">
                    <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Level</p>
                    <div className="grid grid-cols-1 gap-2">
                      {([
                        ["elementary_3", "Elementary Grade 3"],
                        ["elementary_4", "Elementary Grade 4"],
                        ["middle", "Middle Level (grades 5–7)"],
                        ["upper", "Upper Level (grades 8–11)"],
                      ] as const).map(([id, label]) => (
                        <button key={id} type="button" onClick={() => setSsatLevel(id)}
                          className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                            ssatLevel === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                          }`}>{label}</button>
                      ))}
                    </div>
                  </div>
                  {ssatMode === "practice" && (
                    <div className="space-y-4 mb-5">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Subject</p>
                        <div className="grid grid-cols-1 gap-2">
                          {([
                            ["quantitative", "Quantitative"],
                            ["reading", "Reading"],
                            ["verbal", "Verbal"],
                          ] as const).map(([id, label]) => (
                            <button key={id} type="button" onClick={() => setSsatPracticeSubject(id)}
                              className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                                ssatPracticeSubject === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>{label}</button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Questions: {ssatPracticeCount}</p>
                        <input type="range" min={10} max={50} step={5} value={ssatPracticeCount}
                          onChange={(e) => setSsatPracticeCount(Number(e.target.value))}
                          className="w-full accent-[#7FB509] cursor-pointer" />
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Difficulty</p>
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            ["all", "All"],
                            ["easy", "Easy"],
                            ["intermediate", "Intermediate"],
                            ["hard", "Hard"],
                          ] as const).map(([id, label]) => (
                            <button key={id} type="button" onClick={() => setSsatPracticeDifficulty(id)}
                              className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                                ssatPracticeDifficulty === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>{label}</button>
                          ))}
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                        <input type="checkbox" checked={ssatPracticeTimed} onChange={(e) => setSsatPracticeTimed(e.target.checked)}
                          className="accent-[#7FB509] w-4 h-4" />
                        Timed practice (~90s per question)
                      </label>
                    </div>
                  )}
                  {ssatMode === "diagnostic" && (
                    <p className="text-sm text-gray-500 mb-5">
                      Cross-subject readiness: Quantitative (12), Reading (16), and Verbal (20). Timed sections · no writing sample.
                    </p>
                  )}
                  {ssatMode === "mock" && (
                    <div className="mb-5">
                      <p className="text-sm text-gray-500 mb-3">
                        Choose a full official-style mock or a single timed subject:
                      </p>
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setSsatMockScope("full")}
                          className={`w-full text-left rounded-xl px-4 py-3 border-2 cursor-pointer ${
                            ssatMockScope === "full" ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-semibold text-gray-800">Full Mock SSAT</span>
                            <span className="text-xs text-gray-400 whitespace-nowrap">
                              {ssatLevel.startsWith("elementary") ? "88 Q" : "150 Q"}
                            </span>
                          </div>
                          <p className="text-xs text-gray-500 mt-1">
                            Timed scored sections + unscored writing sample
                          </p>
                        </button>
                        {([
                          ["quantitative", "Quantitative only", "30 Q"],
                          ["reading", "Reading only", "35 Q"],
                          ["verbal", "Verbal only", "40 Q"],
                        ] as const).map(([id, label, meta]) => (
                          <button key={id} type="button" onClick={() => setSsatMockScope(id)}
                            className={`w-full flex items-center justify-between rounded-xl px-4 py-3 border-2 cursor-pointer ${
                              ssatMockScope === id ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                            }`}>
                            <span className="text-sm font-semibold text-gray-800">{label}</span>
                            <span className="text-xs text-gray-400">{meta}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <button onClick={() => setSsatConfigStep("mode")}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      Back
                    </button>
                    <button
                      onClick={() => {
                        const q = buildSsatLaunchQuery();
                        setSsatLaunchQuery(q);
                        setShowSsatIntro(false);
                        setSsatConfigStep("mode");
                        setStep(3);
                        setSelectedTest("ssat");
                      }}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      I&apos;m Ready →
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showPSatIntro && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="bg-[#1a2e05] px-6 py-5 text-white">
              <p className="text-xs font-bold uppercase tracking-widest text-[#a3d926] mb-1">SmartMathz</p>
              <h2 className="text-xl font-bold">
                {psatConfigStep === "mode"
                  ? "PSAT Assessment"
                  : psatMode === "practice"
                    ? "Practice setup"
                    : psatMode === "diagnostic"
                      ? "Diagnostic setup"
                      : "Mock PSAT setup"}
              </h2>
            </div>
            <div className="px-6 py-5">
              {psatConfigStep === "mode" ? (
                <>
                  <p className="text-sm text-gray-500 mb-4">Choose how you want to practice (MCQ only):</p>
                  <div className="space-y-2.5 mb-5">
                    {[
                      { id: "diagnostic" as const, title: "Diagnostic", desc: "Shorter cross-subject readiness (~30 Q: R&W + Math) · timed" },
                      { id: "practice" as const, title: "Practice", desc: "10–50 questions in Math or Reading & Writing · optional timer · feedback after each answer" },
                      { id: "mock" as const, title: "Mock PSAT", desc: "Official Full Mock (98 Q) or Math-only / R&W-only · timed modules" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPsatMode(m.id)}
                        className={`w-full text-left rounded-xl px-4 py-3 border-2 transition-colors cursor-pointer ${
                          psatMode === m.id
                            ? "border-[#7FB509] bg-[#f0fce8]"
                            : "border-gray-100 bg-gray-50 hover:border-gray-200"
                        }`}
                      >
                        <p className="text-sm font-bold text-gray-900">{m.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{m.desc}</p>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => { setShowPSatIntro(false); setPsatConfigStep("mode"); }}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      Cancel
                    </button>
                    <button
                      onClick={() => setPsatConfigStep("config")}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      Continue →
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="mb-4">
                    <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Level</p>
                    <div className="grid grid-cols-1 gap-2">
                      {([
                        ["psat_8_9", "PSAT 8/9"],
                        ["psat_10", "PSAT 10"],
                        ["psat_nmsqt", "PSAT/NMSQT"],
                      ] as const).map(([id, label]) => (
                        <button key={id} type="button" onClick={() => setPsatLevel(id)}
                          className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                            psatLevel === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                          }`}>{label}</button>
                      ))}
                    </div>
                  </div>
                  {psatMode === "practice" && (
                    <div className="space-y-4 mb-5">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Subject</p>
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            ["math", "Math"],
                            ["rw", "Reading & Writing"],
                          ] as const).map(([id, label]) => (
                            <button key={id} type="button" onClick={() => setPsatPracticeSubject(id)}
                              className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                                psatPracticeSubject === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>{label}</button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Questions: {psatPracticeCount}</p>
                        <input type="range" min={10} max={50} step={5} value={psatPracticeCount}
                          onChange={(e) => setPsatPracticeCount(Number(e.target.value))}
                          className="w-full accent-[#7FB509] cursor-pointer" />
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Difficulty</p>
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            ["all", "All"],
                            ["easy", "Easy"],
                            ["intermediate", "Intermediate"],
                            ["hard", "Hard"],
                          ] as const).map(([id, label]) => (
                            <button key={id} type="button" onClick={() => setPsatPracticeDifficulty(id)}
                              className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                                psatPracticeDifficulty === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>{label}</button>
                          ))}
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                        <input type="checkbox" checked={psatPracticeTimed} onChange={(e) => setPsatPracticeTimed(e.target.checked)}
                          className="accent-[#7FB509] w-4 h-4" />
                        Timed practice (~90s per question)
                      </label>
                    </div>
                  )}
                  {psatMode === "diagnostic" && (
                    <p className="text-sm text-gray-500 mb-5">
                      Cross-subject readiness: Reading &amp; Writing (16) and Math (14). Timed sections.
                    </p>
                  )}
                  {psatMode === "mock" && (
                    <div className="mb-5">
                      <p className="text-sm text-gray-500 mb-3">
                        Choose a full official mock or a single timed subject:
                      </p>
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setPsatMockScope("full")}
                          className={`w-full text-left rounded-xl px-4 py-3 border-2 cursor-pointer ${
                            psatMockScope === "full" ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-semibold text-gray-800">Full Mock PSAT</span>
                            <span className="text-xs text-gray-400 whitespace-nowrap">98 Q · 2h 14m</span>
                          </div>
                          <p className="text-xs text-gray-500 mt-1">
                            R&amp;W Module 1 → R&amp;W Module 2 → Math Module 1 → Math Module 2
                          </p>
                        </button>
                        {([
                          ["math", "Math only", "44 Q · 70 min"],
                          ["rw", "Reading & Writing only", "54 Q · 64 min"],
                        ] as const).map(([id, label, meta]) => (
                          <button key={id} type="button" onClick={() => setPsatMockScope(id)}
                            className={`w-full flex items-center justify-between rounded-xl px-4 py-3 border-2 cursor-pointer ${
                              psatMockScope === id ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                            }`}>
                            <span className="text-sm font-semibold text-gray-800">{label}</span>
                            <span className="text-xs text-gray-400">{meta}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <button onClick={() => setPsatConfigStep("mode")}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      Back
                    </button>
                    <button
                      onClick={() => {
                        const q = buildPsatLaunchQuery();
                        setPsatLaunchQuery(q);
                        setShowPSatIntro(false);
                        setPsatConfigStep("mode");
                        setStep(3);
                        setSelectedTest("psat");
                      }}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      I&apos;m Ready →
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showSatIntro && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden max-h-[90vh] overflow-y-auto">
            <div className="bg-[#1a2e05] px-6 py-5 text-white">
              <p className="text-xs font-bold uppercase tracking-widest text-[#a3d926] mb-1">SmartMathz</p>
              <h2 className="text-xl font-bold">
                {satConfigStep === "mode"
                  ? "Digital SAT Assessment"
                  : satMode === "practice"
                    ? "Practice setup"
                    : satMode === "diagnostic"
                      ? "Diagnostic setup"
                      : "Mock SAT setup"}
              </h2>
            </div>
            <div className="px-6 py-5">
              {satConfigStep === "mode" ? (
                <>
                  <p className="text-sm text-gray-500 mb-4">Choose how you want to practice (MCQ only):</p>
                  <div className="space-y-2.5 mb-5">
                    {[
                      { id: "diagnostic" as const, title: "Diagnostic", desc: "Shorter cross-subject readiness (~30 Q: R&W + Math) · timed" },
                      { id: "practice" as const, title: "Practice", desc: "10–50 questions in Math or Reading & Writing · optional timer · feedback after each answer" },
                      { id: "mock" as const, title: "Mock SAT", desc: "Full Mock (98 Q across four modules) or Math-only / R&W-only · timed modules" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSatMode(m.id)}
                        className={`w-full text-left rounded-xl px-4 py-3 border-2 transition-colors cursor-pointer ${
                          satMode === m.id
                            ? "border-[#7FB509] bg-[#f0fce8]"
                            : "border-gray-100 bg-gray-50 hover:border-gray-200"
                        }`}
                      >
                        <p className="text-sm font-bold text-gray-900">{m.title}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{m.desc}</p>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => { setShowSatIntro(false); setSatConfigStep("mode"); }}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      Cancel
                    </button>
                    <button
                      onClick={() => setSatConfigStep("config")}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      Continue →
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {satMode === "diagnostic" && (
                    <p className="text-sm text-gray-500 mb-5">
                      Cross-subject readiness: Reading &amp; Writing (16) and Math (14). Timed sections · Digital SAT.
                    </p>
                  )}
                  {satMode === "practice" && (
                    <div className="space-y-4 mb-5">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Subject</p>
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            ["math", "Math"],
                            ["rw", "Reading & Writing"],
                          ] as const).map(([id, label]) => (
                            <button key={id} type="button" onClick={() => setSatPracticeSubject(id)}
                              className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                                satPracticeSubject === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>{label}</button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Questions: {satPracticeCount}</p>
                        <input type="range" min={10} max={50} step={5} value={satPracticeCount}
                          onChange={(e) => setSatPracticeCount(Number(e.target.value))}
                          className="w-full accent-[#7FB509] cursor-pointer" />
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Difficulty</p>
                        <div className="grid grid-cols-2 gap-2">
                          {([
                            ["all", "All"],
                            ["easy", "Easy"],
                            ["intermediate", "Intermediate"],
                            ["hard", "Hard"],
                          ] as const).map(([id, label]) => (
                            <button key={id} type="button" onClick={() => setSatPracticeDifficulty(id)}
                              className={`py-2.5 text-sm font-semibold rounded-xl border cursor-pointer ${
                                satPracticeDifficulty === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>{label}</button>
                          ))}
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                        <input type="checkbox" checked={satPracticeTimed} onChange={(e) => setSatPracticeTimed(e.target.checked)}
                          className="accent-[#7FB509] w-4 h-4" />
                        Timed practice (~90s per question)
                      </label>
                    </div>
                  )}
                  {satMode === "mock" && (
                    <div className="mb-5">
                      <p className="text-sm text-gray-500 mb-3">
                        Choose a full mock or a single timed subject:
                      </p>
                      <div className="space-y-2">
                        <button
                          type="button"
                          onClick={() => setSatMockScope("full")}
                          className={`w-full text-left rounded-xl px-4 py-3 border-2 cursor-pointer ${
                            satMockScope === "full" ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-3">
                            <span className="text-sm font-semibold text-gray-800">Full Mock SAT</span>
                            <span className="text-xs text-gray-400 whitespace-nowrap">98 Q · 2h 14m</span>
                          </div>
                          <p className="text-xs text-gray-500 mt-1">
                            R&amp;W Module 1 → R&amp;W Module 2 → Math Module 1 → Math Module 2
                          </p>
                        </button>
                        {([
                          ["math", "Math only", "44 Q · 70 min"],
                          ["rw", "Reading & Writing only", "54 Q · 64 min"],
                        ] as const).map(([id, label, meta]) => (
                          <button key={id} type="button" onClick={() => setSatMockScope(id)}
                            className={`w-full flex items-center justify-between rounded-xl px-4 py-3 border-2 cursor-pointer ${
                              satMockScope === id ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                            }`}>
                            <span className="text-sm font-semibold text-gray-800">{label}</span>
                            <span className="text-xs text-gray-400">{meta}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-3">
                    <button onClick={() => setSatConfigStep("mode")}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      Back
                    </button>
                    <button
                      onClick={() => {
                        const q = buildSatLaunchQuery();
                        setSatLaunchQuery(q);
                        setShowSatIntro(false);
                        setSatConfigStep("mode");
                        setStep(3);
                        setSelectedTest("sat");
                      }}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      I&apos;m Ready →
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showShsatIntro && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden max-h-[90vh] flex flex-col">
            <div className="bg-[#1a2e05] px-6 py-5 text-white flex-shrink-0">
              <p className="text-xs font-bold uppercase tracking-widest text-[#a3d926] mb-1">SmartMathz</p>
              <h2 className="text-xl font-bold">
                {shsatConfigStep === "mode"
                  ? "SHSAT Assessment"
                  : shsatMode === "practice"
                    ? "Practice setup"
                    : shsatMode === "diagnostic"
                      ? "Diagnostic setup"
                      : "Mock SHSAT setup"}
              </h2>
            </div>
            <div className="px-6 py-5 overflow-y-auto">
              {shsatConfigStep === "mode" ? (
                <>
                  <p className="text-sm text-gray-500 mb-4">Choose how you want to practice today.</p>
                  <div className="space-y-2.5 mb-5">
                    {(
                      [
                        { id: "diagnostic" as const, title: "Diagnostic", desc: "Shorter cross-subject readiness (~40 Q: 20 ELA + 20 Math) · timed" },
                        { id: "practice" as const, title: "Practice", desc: "10–50 questions · one subject · optional timer · instant feedback" },
                        { id: "mock" as const, title: "Mock SHSAT", desc: "Full Mock 100 Q (50 ELA + 50 Math, 90 min each) or single subject · timed" },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setShsatMode(m.id)}
                        className={`w-full text-left rounded-xl border px-4 py-3 cursor-pointer transition-colors ${
                          shsatMode === m.id
                            ? "border-[#7FB509] bg-[#f0fce8]"
                            : "border-gray-100 bg-gray-50 hover:border-gray-200"
                        }`}
                      >
                        <span className="block text-sm font-semibold text-gray-800">{m.title}</span>
                        <span className="block text-xs text-gray-500 mt-0.5">{m.desc}</span>
                      </button>
                    ))}
                  </div>
                  <div className="flex gap-3">
                    <button onClick={() => setShowShsatIntro(false)}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      Cancel
                    </button>
                    <button onClick={() => setShsatConfigStep("config")}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      Continue →
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <div className="mb-4">
                    <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Level</p>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ["grade_8", "Grade 8 → 9"],
                          ["grade_9", "Grade 9 → 10"],
                        ] as const
                      ).map(([id, label]) => (
                        <button key={id} type="button" onClick={() => setShsatLevel(id)}
                          className={`py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                            shsatLevel === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                          }`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {shsatMode === "diagnostic" && (
                    <p className="text-sm text-gray-500 mb-5">
                      Cross-subject readiness: ELA (20) and Math (20). Timed sections (~36 min each).
                    </p>
                  )}
                  {shsatMode === "practice" && (
                    <div className="space-y-4 mb-5">
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Subject</p>
                        <div className="grid grid-cols-2 gap-2">
                          {(
                            [
                              ["ela", "ELA"],
                              ["math", "Math"],
                            ] as const
                          ).map(([id, label]) => (
                            <button key={id} type="button" onClick={() => setShsatPracticeSubject(id)}
                              className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                                shsatPracticeSubject === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>
                              {label}
                            </button>
                          ))}
                        </div>
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Questions: {shsatPracticeCount}</p>
                        <input type="range" min={10} max={50} step={5} value={shsatPracticeCount}
                          onChange={(e) => setShsatPracticeCount(Number(e.target.value))}
                          className="w-full accent-[#7FB509]" />
                      </div>
                      <div>
                        <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Difficulty</p>
                        <div className="grid grid-cols-4 gap-1.5">
                          {(["all", "easy", "intermediate", "hard"] as const).map((id) => (
                            <button key={id} type="button" onClick={() => setShsatPracticeDifficulty(id)}
                              className={`py-2 rounded-xl border text-[10px] font-bold uppercase cursor-pointer transition-colors ${
                                shsatPracticeDifficulty === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                              }`}>
                              {id === "intermediate" ? "Med" : id}
                            </button>
                          ))}
                        </div>
                      </div>
                      <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                        <input type="checkbox" checked={shsatPracticeTimed} onChange={(e) => setShsatPracticeTimed(e.target.checked)}
                          className="accent-[#7FB509]" />
                        Timed practice
                      </label>
                    </div>
                  )}
                  {shsatMode === "mock" && (
                    <div className="space-y-3 mb-5">
                      <button type="button" onClick={() => setShsatMockScope("full")}
                        className={`w-full text-left rounded-xl border px-4 py-3 cursor-pointer transition-colors ${
                          shsatMockScope === "full" ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                        }`}>
                        <div className="flex items-center justify-between">
                          <span className="text-sm font-semibold text-gray-800">Full Mock SHSAT</span>
                          <span className="text-xs text-gray-400">100 Q · 180 min</span>
                        </div>
                      </button>
                      {(
                        [
                          ["ela", "ELA only", "50 Q · 90 min"],
                          ["math", "Math only", "50 Q · 90 min"],
                        ] as const
                      ).map(([id, title, meta]) => (
                        <button key={id} type="button" onClick={() => setShsatMockScope(id)}
                          className={`w-full text-left rounded-xl border px-4 py-3 cursor-pointer transition-colors ${
                            shsatMockScope === id ? "border-[#7FB509] bg-[#f0fce8]" : "border-gray-100 bg-gray-50"
                          }`}>
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-semibold text-gray-800">{title}</span>
                            <span className="text-xs text-gray-400">{meta}</span>
                          </div>
                        </button>
                      ))}
                      {shsatMockScope === "full" && (
                        <div>
                          <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Start with</p>
                          <div className="grid grid-cols-2 gap-2">
                            {(
                              [
                                ["ela", "ELA first"],
                                ["math", "Math first"],
                              ] as const
                            ).map(([id, label]) => (
                              <button key={id} type="button" onClick={() => setShsatStartSubject(id)}
                                className={`py-2.5 rounded-xl border text-xs font-bold cursor-pointer transition-colors ${
                                  shsatStartSubject === id ? "border-[#7FB509] bg-[#f0fce8] text-[#5a8508]" : "border-gray-200 text-gray-700"
                                }`}>
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                  <div className="flex gap-3">
                    <button onClick={() => setShsatConfigStep("mode")}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                      ← Back
                    </button>
                    <button
                      onClick={() => {
                        const q = buildShsatLaunchQuery();
                        setShsatLaunchQuery(q);
                        setShowShsatIntro(false);
                        setShsatConfigStep("mode");
                        setStep(3);
                        setSelectedTest("shsat");
                      }}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors">
                      I&apos;m Ready →
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {showUkComingSoon && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-[#1a2e05] px-6 py-5 text-white">
              <p className="text-xs font-bold uppercase tracking-widest text-[#a3d926] mb-1">SmartMathz</p>
              <h2 className="text-xl font-bold">UK Quiz Assessment</h2>
            </div>
            <div className="px-6 py-6 text-center">
              <p className="text-2xl font-bold text-gray-900 mb-2">Coming soon</p>
              <p className="text-sm text-gray-500 mb-2">
                {selectedGrade
                  ? `Question banks for ${selectedGrade} are being prepared.`
                  : "UK question banks are being prepared."}
              </p>
              <p className="text-sm text-gray-500 mb-6">
                The UK assessment will follow the same Maths → ELA → Science flow as the US evaluation.
                Check back once your year&apos;s bank is ready.
              </p>
              <button
                onClick={() => { setShowUkComingSoon(false); resetSelection(); }}
                className="w-full py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal ── */}
      {selectedTest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className={`bg-white rounded-3xl shadow-2xl w-full transition-all duration-300 max-h-[90vh] overflow-y-auto
                          ${step === 2 ? "max-w-4xl" : "max-w-md"}`}>

            {/* Modal header */}
            <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                {step > 1 && (
                  <button
                    onClick={() => {
                      if (step === 2) {
                        resetSelection();
                        return;
                      }
                      // step 3 (passcode) — return to the correct prior screen
                      setPasscodeInput("");
                      setPasscodeError("");
                      if (selectedGrade === "GED") {
                        setSelectedTest(null);
                        setShowGedIntro(true);
                        setGedConfigStep(gedMode === "diagnostic" ? "mode" : "config");
                        return;
                      }
                      if (selectedGrade === "PSAT") {
                        setSelectedTest(null);
                        setShowPSatIntro(true);
                        setPsatConfigStep("config");
                        return;
                      }
                      if (selectedGrade === "SSAT") {
                        setSelectedTest(null);
                        setShowSsatIntro(true);
                        setSsatConfigStep("config");
                        return;
                      }
                      if (selectedGrade === "SHSAT") {
                        setSelectedTest(null);
                        setShowShsatIntro(true);
                        setShsatConfigStep("config");
                        return;
                      }
                      if (selectedGrade === "SAT") {
                        resetSelection();
                        return;
                      }
                      setStep(2);
                    }}
                    className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer transition-colors text-gray-500 mr-1"
                  >
                    ←
                  </button>
                )}
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-[#7FB509]">
                    {isQuizAssessment || isUkQuizAssessment
                      ? `Step ${step === 2 ? 1 : 2} of 2`
                      : selectedGrade === "GED" ||
                          selectedGrade === "PSAT" ||
                          selectedGrade === "SSAT" ||
                          selectedGrade === "SHSAT" ||
                          selectedGrade === "SAT"
                        ? "Final step"
                        : `Step ${step}`}
                  </p>
                  <h2 className="text-lg font-bold text-gray-900">
                    {step === 2
                      ? isUkQuizAssessment
                        ? "Select Year"
                        : "Select Grade"
                      : "Enter Passcode"}
                  </h2>
                </div>
              </div>
              <button onClick={resetSelection} className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer transition-colors text-gray-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-6 py-5">

              {/* ── Step 2: Grade / Year ── */}
              {step === 2 && (
                <div>
                  <p className="text-sm text-gray-500 mb-4">
                    {isUkQuizAssessment
                      ? "Choose your UK year group to continue."
                      : "Choose your grade level to continue."}
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5 mb-6">
                    {gradePickerOptions.map((grade) => {
                      const yearReady = !isUkQuizAssessment || hasUkBanksReady(grade);
                      return (
                        <button
                          key={grade}
                          onClick={() => setSelectedGrade(grade)}
                          className={`relative flex items-center justify-center gap-2 py-3 px-3 rounded-xl border text-sm font-semibold
                                      cursor-pointer transition-all duration-150 hover:scale-[1.02]
                            ${selectedGrade === grade
                              ? "bg-[#7FB509] text-white border-[#7FB509] shadow-md"
                              : "bg-gray-50 border-gray-200 text-gray-700 hover:border-[#7FB509] hover:bg-green-50"
                            }`}
                        >
                          {getGradeIcon(grade)}
                          <span className="truncate">{grade}</span>
                          {isUkQuizAssessment && !yearReady && (
                            <span className={`absolute -top-1.5 -right-1.5 text-[9px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded-full
                              ${selectedGrade === grade ? "bg-white text-[#7FB509]" : "bg-amber-100 text-amber-700"}`}>
                              Soon
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                  <button
                    onClick={() => {
                      if (!selectedGrade) return;
                      if (isUkQuizAssessment && !hasUkBanksReady(selectedGrade)) {
                        setShowUkComingSoon(true);
                        return;
                      }
                      setStep(3);
                    }}
                    disabled={!selectedGrade}
                    className="w-full py-3 text-sm font-bold rounded-xl cursor-pointer transition-all duration-150
                               bg-[#7FB509] hover:bg-[#6b970a] text-white disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Continue →
                  </button>
                </div>
              )}

              {/* ── Step 3: Passcode ── */}
              {step === 3 && (
                <div className="flex flex-col items-center text-center py-2">
                  <div className="w-14 h-14 rounded-2xl bg-green-50 flex items-center justify-center mb-4">
                    <Lock className="w-7 h-7 text-[#7FB509]" />
                  </div>
                  <p className="text-sm text-gray-500 mb-1">Passcode required for</p>
                  <p className="text-xl font-bold text-gray-900 mb-6">{selectedGrade}</p>

                  <input
                    type="text"
                    value={passcodeInput}
                    onChange={(e) => { setPasscodeInput(e.target.value); setPasscodeError(""); }}
                    onKeyDown={(e) => e.key === "Enter" && validatePasscodeAndStart()}
                    placeholder="Enter passcode"
                    className="w-full text-center text-lg font-bold tracking-widest py-3 px-4 rounded-xl
                               border-2 border-gray-200 focus:border-[#7FB509] focus:outline-none
                               focus:ring-2 focus:ring-[#7FB509]/20 transition-all"
                  />
                  {passcodeError && (
                    <p className="text-red-500 text-sm mt-2 font-medium">{passcodeError}</p>
                  )}

                  <button
                    onClick={validatePasscodeAndStart}
                    disabled={!passcodeInput}
                    className="w-full mt-5 py-3 text-sm font-bold rounded-xl cursor-pointer transition-all
                               bg-[#7FB509] hover:bg-[#6b970a] text-white disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    Start Test
                  </button>
                </div>
              )}

              {/* ── Direct start (non-assessment tests) ── */}
              {!isQuizAssessment && !isUkQuizAssessment && selectedGrade !== "GED" && selectedGrade !== "SAT" && selectedGrade !== "PSAT" && selectedGrade !== "SHSAT" && selectedGrade !== "SSAT" && (
                <div className="text-center py-4">
                  <p className="text-gray-600 text-sm mb-6">
                    Ready to take the{" "}
                    <span className="font-bold text-gray-900">
                      {quizData.find((t) => t.id === selectedTest)?.title}
                    </span>{" "}
                    test?
                  </p>
                  <div className="flex gap-3">
                    <button
                      onClick={resetSelection}
                      className="flex-1 py-3 text-sm font-bold border border-gray-200 text-gray-600
                                 rounded-xl hover:bg-gray-50 cursor-pointer transition-colors"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={() => {
                        if (selectedTest) router.push(`/quiz/${selectedTest}`);
                      }}
                      className="flex-1 py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6b970a]
                                 text-white rounded-xl cursor-pointer transition-colors"
                    >
                      Start Test
                    </button>
                  </div>
                </div>
              )}

            </div>
          </div>
        </div>
      )}

      {showApComingSoon && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md overflow-hidden">
            <div className="bg-[#1a2e05] px-6 py-5 text-white">
              <p className="text-xs font-bold uppercase tracking-widest text-[#a3d926] mb-1">SmartMathz</p>
              <h2 className="text-xl font-bold">Advanced Placement</h2>
            </div>
            <div className="px-6 py-6 text-center">
              <p className="text-2xl font-bold text-gray-900 mb-2">Coming soon</p>
              <p className="text-sm text-gray-500 mb-6">
                AP practice banks are being prepared. We&apos;ll unlock Start Quiz once published courses are available.
              </p>
              <button
                onClick={() => setShowApComingSoon(false)}
                className="w-full py-3 text-sm font-bold bg-[#7FB509] hover:bg-[#6a9a07] text-white rounded-xl cursor-pointer transition-colors"
              >
                Got it
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ── Grid ─────────────────────────────────────────────────────
export default function QuizCardGrid({
  tests = quizData,
  query = '',
}: {
  tests?: QuizCardProps[];
  query?: string;
}) {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-16 py-8">
      {tests.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-gray-200 bg-white px-6 py-16 text-center">
          <p className="text-base font-semibold text-gray-800">No tests match &quot;{query.trim()}&quot;</p>
          <p className="mt-1 text-sm text-gray-500">Try a test name like SAT, PSAT, or GED.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 lg:gap-6">
          {tests.map((quiz) => (
            <QuizCard key={quiz.id} {...quiz} />
          ))}
        </div>
      )}
    </div>
  );
}