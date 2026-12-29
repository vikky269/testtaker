import SkillResultsSummary from "@/app/components/SkillResultsSummary";
import GradeResultsLayout from "@/app/components/GradeResultsLayout";
import { buildSkillBreakdown } from "@/app/utils/skillBreakdown";

// Post-submission results — 2-column layout, score cards, Review + Home actions.

interface ResultsScreenProps {
  isGrade9Or10: boolean;
  isSat?: boolean;
  isGed?: boolean;
  gedMode?: "diagnostic" | "practice" | "mock";
  /** Branding for copy (SAT, PSAT, SHSAT, GED, SSAT, …). */
  examLabel?: string;
  satReadingScore?: number | null;
  satMathScore?: number | null;
  satCorrectCount?: number;
  /** Override labels on the 2-card SAT-style branch. */
  satSectionLabels?: { math?: string; reading?: string };
  /** When false, hide the SAT readiness band (use for PSAT/SHSAT). */
  showSatReadiness?: boolean;
  gedScores?: { math: string; rla: string; science: string; social: string; overall: string };
  gedSectionLabels?: Partial<Record<"math" | "rla" | "science" | "social", string>>;
  gedResultsEyebrow?: string;
  resultsSubtitle?: string;
  gedTopicBreakdown?: Array<{
    section: string;
    topic: string;
    correct: number;
    total: number;
    percent: number;
  }>;
  /** Map topic-breakdown section keys → gedScores keys for "taken" detection. */
  gedSectionKeys?: Partial<Record<"math" | "rla" | "science" | "social", string | string[]>>;
  /** Which GED-style cards to show (default: all four). */
  gedCardKeys?: Array<"math" | "rla" | "science" | "social">;
  calculateSectionScore: (section: "math" | "ela" | "science") => string | null;
  calculateScore: () => {
    combined?: string;
    mathScore?: string;
    elaScore?: string;
    combinedScore?: string;
  };
  totalQuestions: number;
  answeredCount: number;
  onGoHome: () => void;
  onReview: () => void;
  gradeLabel?: string;
  studentName?: string;
  /** Two-column results layout for the US and UK grade assessments. */
  gradeRegion?: "us" | "uk";
  onDownloadReport?: () => void;
  quizQuestions?: Array<{
    question: string;
    correctAnswer?: string;
    answer?: string;
    subject?: string;
    topic?: string;
    domain?: string;
  }>;
  answers?: Record<string, string>;
}

function getSatReadinessBand(correctCount: number, outOf: number): {
  label: string;
  desc: string;
  colorClass: string;
  bgClass: string;
} {
  const pct = outOf > 0 ? (correctCount / outOf) * 100 : 0;
  if (pct >= 90)
    return {
      label: "Strong",
      desc: "On track for a competitive score.",
      colorClass: "text-emerald-700",
      bgClass: "bg-emerald-50 border-emerald-200",
    };
  if (pct >= 70)
    return {
      label: "Solid Foundation",
      desc: "Focus on missed question types for refinement.",
      colorClass: "text-blue-700",
      bgClass: "bg-blue-50 border-blue-200",
    };
  if (pct >= 50)
    return {
      label: "Developing",
      desc: "Review core concepts before your next timed practice.",
      colorClass: "text-amber-700",
      bgClass: "bg-amber-50 border-amber-200",
    };
  return {
    label: "Foundational",
    desc: "Foundational review recommended before timed practice.",
    colorClass: "text-red-700",
    bgClass: "bg-red-50 border-red-200",
  };
}

function getGedBand(score: number): { label: string; colorClass: string } {
  if (score >= 85) return { label: "Strong", colorClass: "text-emerald-700" };
  if (score >= 70) return { label: "Proficient", colorClass: "text-blue-700" };
  if (score >= 50) return { label: "Developing", colorClass: "text-amber-700" };
  if (score >= 30) return { label: "Emerging", colorClass: "text-orange-700" };
  return { label: "Foundational", colorClass: "text-red-700" };
}

function ActionButtons({
  brandGreen,
  onReview,
  onGoHome,
}: {
  brandGreen: boolean;
  onReview: () => void;
  onGoHome: () => void;
}) {
  const primary = brandGreen
    ? "bg-[#7FB509] hover:bg-[#6a9a07]"
    : "bg-emerald-500 hover:bg-emerald-600";
  const secondary = brandGreen
    ? "border-[#7FB509] text-[#5a8508] hover:bg-[#f0fce8]"
    : "border-indigo-500 text-indigo-600 hover:bg-indigo-50";

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <button
        type="button"
        className={`w-full px-6 py-3.5 ${primary} text-white font-bold rounded-2xl shadow-md hover:shadow-lg transition-all duration-200 cursor-pointer`}
        onClick={onReview}
      >
        Review assessment
      </button>
      <button
        type="button"
        className={`w-full px-6 py-3.5 bg-white border-2 ${secondary} font-bold rounded-2xl transition-all duration-200 cursor-pointer`}
        onClick={onGoHome}
      >
        Back to home
      </button>
    </div>
  );
}

export default function ResultsScreen({
  isGrade9Or10,
  isSat = false,
  isGed = false,
  gedMode = "diagnostic",
  examLabel,
  satReadingScore,
  satMathScore,
  satCorrectCount = 0,
  satSectionLabels,
  showSatReadiness = true,
  gedScores,
  gedSectionLabels,
  gedResultsEyebrow,
  resultsSubtitle,
  gedTopicBreakdown = [],
  gedSectionKeys,
  gedCardKeys,
  calculateSectionScore,
  calculateScore,
  totalQuestions,
  answeredCount,
  onGoHome,
  onReview,
  gradeLabel,
  studentName,
  gradeRegion,
  onDownloadReport,
  quizQuestions,
  answers,
}: ResultsScreenProps) {
  const brandGreen =
    isGed ||
    examLabel === "SHSAT" ||
    examLabel === "PSAT" ||
    examLabel === "SSAT" ||
    examLabel === "SAT";
  const badgeClass = brandGreen ? "bg-[#7FB509]" : "bg-indigo-600";
  const examName = examLabel || (isGed ? "GED" : isSat ? "SAT" : "Quiz");

  const satBand =
    isSat && showSatReadiness
      ? getSatReadinessBand(satCorrectCount, totalQuestions || 20)
      : null;

  if (
    isGrade9Or10 &&
    !isSat &&
    !isGed &&
    quizQuestions &&
    quizQuestions.length > 0 &&
    answers
  ) {
    const breakdown = buildSkillBreakdown(quizQuestions, answers);
    if (gradeRegion) {
      return (
        <GradeResultsLayout
          title={gradeLabel || "Grade assessment"}
          breakdown={breakdown}
          studentName={studentName}
          region={gradeRegion}
          onDownloadReport={onDownloadReport}
          onReview={onReview}
          onGoHome={onGoHome}
        />
      );
    }
    return (
      <SkillResultsSummary
        title={gradeLabel || "Grade assessment"}
        breakdown={breakdown}
        onReview={onReview}
        onGoHome={onGoHome}
        studentName={studentName}
      />
    );
  }

  const subtitle =
    resultsSubtitle ||
    (isGed
      ? `Here's how you did across each ${examName} section`
      : isSat
        ? `Here's how you did across each ${examName} section`
        : "Here's how you did across each section");

  const sectionTaken = (cardKey: "math" | "rla" | "science" | "social", score: string) => {
    if (gedMode === "diagnostic") return true;
    const mapped = gedSectionKeys?.[cardKey];
    const keys = mapped
      ? Array.isArray(mapped)
        ? mapped
        : [mapped]
      : [cardKey];
    if (gedTopicBreakdown.length > 0) {
      // Prefer explicit section mapping from the exam page (modules like rw1/quant1/ela).
      if (gedTopicBreakdown.some((t) => keys.includes(t.section) && t.total > 0)) {
        return true;
      }
      // Fallback if breakdown was remapped onto GED card keys.
      if (gedTopicBreakdown.some((t) => t.section === cardKey && t.total > 0)) {
        return true;
      }
      // Breakdown present but this card's sections weren't on the form.
      return false;
    }
    return Number(score) > 0;
  };

  const leftColumn = (
    <>
      {isGed && gedScores ? (
        <>
          <p className="text-xs font-bold uppercase tracking-widest text-[#5a8508] mb-4">
            {gedResultsEyebrow
              ? gedResultsEyebrow
              : gedMode === "practice"
                ? "Practice results"
                : gedMode === "mock"
                  ? gedTopicBreakdown.some(
                      (t) => t.section !== gedTopicBreakdown[0]?.section
                    )
                    ? `Full Mock ${examName} results`
                    : `Mock ${examName} results`
                  : "Diagnostic results"}
          </p>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            {(
              [
                {
                  key: "math" as const,
                  label: gedSectionLabels?.math || "Math",
                  emoji: "🔢",
                  score: gedScores.math,
                },
                {
                  key: "rla" as const,
                  label: gedSectionLabels?.rla || "RLA",
                  emoji: "📖",
                  score: gedScores.rla,
                },
                {
                  key: "science" as const,
                  label: gedSectionLabels?.science || "Science",
                  emoji: "🔬",
                  score: gedScores.science,
                },
                {
                  key: "social" as const,
                  label: gedSectionLabels?.social || "Social Studies",
                  emoji: "🌍",
                  score: gedScores.social,
                },
              ] as const
            )
              .filter((card) =>
                !gedCardKeys ? true : gedCardKeys.includes(card.key)
              )
              .map(({ key, label, emoji, score }) => {
                const taken = sectionTaken(key, score);
                return (
                  <div
                    key={key}
                    className={`bg-white rounded-2xl shadow-sm border p-5 text-center transition-transform duration-200 ${
                      taken
                        ? "border-gray-100 hover:-translate-y-1"
                        : "border-dashed border-gray-200 bg-gray-50/80"
                    }`}
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl mx-auto mb-3 ${
                        taken ? "bg-[#f0fce8]" : "bg-gray-100"
                      }`}
                    >
                      {emoji}
                    </div>
                    <p
                      className={`text-xs font-extrabold uppercase tracking-widest mb-1 ${
                        taken ? "text-[#5a8508]" : "text-gray-400"
                      }`}
                    >
                      {label}
                    </p>
                    {taken ? (
                      <>
                        <p className="text-3xl font-extrabold text-[#5a8508] leading-none">
                          {Number(score).toFixed(0)}%
                        </p>
                        <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#7FB509]"
                            style={{ width: `${Number(score)}%` }}
                          />
                        </div>
                      </>
                    ) : (
                      <>
                        <p className="text-base font-bold text-gray-400 leading-snug mt-1">
                          Not selected
                        </p>
                        <p className="text-[11px] text-gray-400 mt-1">
                          This section wasn&apos;t part of your{" "}
                          {gedMode === "practice" ? "practice" : "mock"}
                        </p>
                      </>
                    )}
                  </div>
                );
              })}
          </div>
        </>
      ) : isSat ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 text-center hover:-translate-y-1 transition-transform duration-200">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-xl mx-auto mb-3">
              🔢
            </div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-indigo-500 mb-1">
              {satSectionLabels?.math || "Mathematics"}
            </p>
            {satMathScore != null ? (
              <>
                <p className="text-4xl font-extrabold text-indigo-600 leading-none">
                  {satMathScore}%
                </p>
                <div className="mt-3 h-1.5 rounded-full bg-indigo-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-indigo-500"
                    style={{ width: `${satMathScore}%` }}
                  />
                </div>
              </>
            ) : (
              <p className="text-base font-bold text-gray-400 mt-1">Not selected</p>
            )}
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 text-center hover:-translate-y-1 transition-transform duration-200">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-xl mx-auto mb-3">
              📖
            </div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-500 mb-1">
              {satSectionLabels?.reading || "Reading and Writing"}
            </p>
            {satReadingScore != null ? (
              <>
                <p className="text-4xl font-extrabold text-emerald-600 leading-none">
                  {satReadingScore}%
                </p>
                <div className="mt-3 h-1.5 rounded-full bg-emerald-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${satReadingScore}%` }}
                  />
                </div>
              </>
            ) : (
              <p className="text-base font-bold text-gray-400 mt-1">Not selected</p>
            )}
          </div>
        </div>
      ) : isGrade9Or10 ? (
        <div
          className={`grid grid-cols-1 gap-4 ${
            calculateSectionScore("science") == null ? "sm:grid-cols-2" : "sm:grid-cols-3"
          }`}
        >
          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 text-center hover:-translate-y-1 transition-transform duration-200">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-xl mx-auto mb-3">
              🔢
            </div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-indigo-500 mb-1">
              Math
            </p>
            <p className="text-4xl font-extrabold text-indigo-600 leading-none">
              {calculateSectionScore("math")}%
            </p>
            <div className="mt-3 h-1.5 rounded-full bg-indigo-100 overflow-hidden">
              <div
                className="h-full rounded-full bg-indigo-500"
                style={{ width: `${calculateSectionScore("math")}%` }}
              />
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 text-center hover:-translate-y-1 transition-transform duration-200">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-xl mx-auto mb-3">
              📖
            </div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-500 mb-1">
              ELA
            </p>
            {calculateSectionScore("ela") !== null ? (
              <>
                <p className="text-4xl font-extrabold text-emerald-600 leading-none">
                  {calculateSectionScore("ela")}%
                </p>
                <div className="mt-3 h-1.5 rounded-full bg-emerald-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-emerald-500"
                    style={{ width: `${calculateSectionScore("ela")}%` }}
                  />
                </div>
              </>
            ) : (
              <p className="text-lg font-bold text-gray-400 mt-1">Skipped</p>
            )}
          </div>

          {calculateSectionScore("science") !== null && (
            <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-5 text-center hover:-translate-y-1 transition-transform duration-200">
              <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center text-xl mx-auto mb-3">
                🔬
              </div>
              <p className="text-xs font-extrabold uppercase tracking-widest text-amber-500 mb-1">
                Science
              </p>
              <p className="text-4xl font-extrabold text-amber-600 leading-none">
                {calculateSectionScore("science")}%
              </p>
              <div className="mt-3 h-1.5 rounded-full bg-amber-100 overflow-hidden">
                <div
                  className="h-full rounded-full bg-amber-500"
                  style={{ width: `${calculateSectionScore("science")}%` }}
                />
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 p-8 text-center">
          <p className="text-xs font-extrabold uppercase tracking-widest text-indigo-400 mb-2">
            Overall Score
          </p>
          <p className="text-6xl font-extrabold text-indigo-600">
            {Number(calculateScore().combined).toFixed(2)}%
          </p>
          <div className="mt-4 h-2 rounded-full bg-indigo-100 overflow-hidden max-w-xs mx-auto">
            <div
              className="h-full rounded-full bg-indigo-500"
              style={{ width: `${Number(calculateScore().combined)}%` }}
            />
          </div>
        </div>
      )}

      {isGed && gedScores && gedTopicBreakdown.length > 0 && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mt-5">
          <p className="text-xs font-extrabold uppercase tracking-widest text-gray-400 mb-3">
            Topic breakdown
          </p>
          <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
            {gedTopicBreakdown.slice(0, 12).map((t) => (
              <div key={`${t.section}-${t.topic}`} className="flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-800 truncate">{t.topic}</p>
                  <p className="text-[11px] text-gray-400 uppercase tracking-wide">
                    {t.section} · {t.correct}/{t.total}
                  </p>
                </div>
                <p className="text-sm font-bold text-[#5a8508] tabular-nums">{t.percent}%</p>
                <div className="w-20 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#7FB509]"
                    style={{ width: `${t.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );

  const rightColumn = (
    <div className="space-y-5">
      {isGed && gedScores ? (
        (() => {
          const overall = Number(gedScores.overall);
          const band = getGedBand(overall);
          return (
            <div className="border rounded-2xl px-6 py-5 text-center bg-gray-50 border-gray-200">
              <p className="text-xs font-extrabold uppercase tracking-widest text-gray-400 mb-1">
                Overall score
              </p>
              <p className="text-4xl font-extrabold text-gray-900 mb-1">
                {Number(gedScores.overall).toFixed(0)}%
              </p>
              <p className={`text-sm font-bold ${band.colorClass}`}>{band.label}</p>
            </div>
          );
        })()
      ) : satBand ? (
        <div className={`border rounded-2xl px-6 py-5 text-center ${satBand.bgClass}`}>
          <p className="text-xs font-extrabold uppercase tracking-widest text-gray-400 mb-1">
            {examName} readiness · {satCorrectCount} / {totalQuestions} correct
          </p>
          <p className={`text-2xl font-extrabold mb-1 ${satBand.colorClass}`}>{satBand.label}</p>
          <p className={`text-sm font-medium ${satBand.colorClass}`}>{satBand.desc}</p>
        </div>
      ) : isSat ? (
        <div className="border rounded-2xl px-6 py-5 text-center bg-[#f7faf5] border-[#dce8d4]">
          <p className="text-xs font-extrabold uppercase tracking-widest text-gray-400 mb-1">
            Overall score
          </p>
          <p className="text-4xl font-extrabold text-gray-900 mb-1">
            {Number(calculateScore().combined || 0).toFixed(0)}%
          </p>
          <p className="text-sm text-gray-500">
            {answeredCount} of {totalQuestions} answered
          </p>
        </div>
      ) : (
        <div className="border rounded-2xl px-6 py-5 text-center bg-gray-50 border-gray-200">
          <p className="text-xs font-extrabold uppercase tracking-widest text-gray-400 mb-1">
            Progress
          </p>
          <p className="text-lg font-bold text-gray-800">
            {answeredCount} / {totalQuestions} answered
          </p>
        </div>
      )}

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
        <p className="text-xs font-extrabold uppercase tracking-widest text-gray-400 mb-3">
          Next steps
        </p>
        <ActionButtons brandGreen={brandGreen} onReview={onReview} onGoHome={onGoHome} />
      </div>
    </div>
  );

  return (
    <div className="w-full max-w-5xl mx-auto px-4 py-8 sm:py-10">
      <div className="text-center mb-8">
        <span
          className={`inline-block ${badgeClass} text-white text-xs font-bold uppercase tracking-widest px-4 py-1 rounded-full mb-3`}
        >
          Quiz Complete
        </span>
        <h1 className="text-3xl font-extrabold text-gray-900">Your Results</h1>
        <p className="text-sm text-gray-400 font-semibold mt-1">{subtitle}</p>
        <p className="text-base font-medium text-gray-600 mt-3">
          {answeredCount} of {totalQuestions} questions answered
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-start">
        <div>{leftColumn}</div>
        <div className="lg:sticky lg:top-6">{rightColumn}</div>
      </div>
    </div>
  );
}
