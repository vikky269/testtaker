"use client";

// app/quiz/ged/review/page.tsx
// GED review page — modeled on the main quiz review page's layout (score
// cards, stats strip, SectionBlock per section, download button), but reads
// from test_submissions directly rather than URL params/context, since
// that's the durable source of truth already used by My Tests and the
// admin GED review page. Works even after a fresh navigation, a refresh,
// or on a different device — no in-memory state required.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, withTimeout } from "@/lib/supabaseClient";
import { toast } from "react-hot-toast";
import {
  GED_SECTIONS,
  GED_SECTION_LABELS,
  type GEDSectionKey,
} from "@/app/data/geddata";
import { generateGedReport } from "@/app/utils/generateGedReport";
import SectionBlock from "@/app/components/SectionBlock/SectionBlock";
import {
  bankReviewSections,
  isReviewAnswerCorrect,
  type ReviewQuestion,
} from "@/app/utils/bankReviewSections";

interface GedSubmission {
  id: string;
  created_at: string;
  full_name: string | null;
  email: string | null;
  questions: { question: string; options: string[]; correctAnswer?: string; answer?: string }[];
  answers: Record<string, string>;
  math_score: number | null;
  ela_score: number | null;        // RLA
  science_score: number | null;
  social_studies_score: number | null;
  overall_score: number | null;
  durations: {
    totalDuration?: number;
    mathDuration?: number;
    elaDuration?: number;          // RLA
    scienceDuration?: number;
    socialDuration?: number;
  } | null;
}

const fmtSec = (s?: number) => {
  if (!s || s <= 0) return "—";
  const m = Math.floor(s / 60), sec = s % 60;
  return `${m}m ${sec}s`;
};

const SECTION_COLOR: Record<GEDSectionKey, "green"> = {
  math: "green", rla: "green", science: "green", social: "green",
};
const SECTION_EMOJI: Record<GEDSectionKey, string> = {
  math: "🔢", rla: "📖", science: "🔬", social: "🌍",
};

export default function GedReviewPage() {
  const router = useRouter();
  const [sub, setSub] = useState<GedSubmission | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const load = async () => {
      const result = await withTimeout(supabase.auth.getSession());
      const user = result?.data?.session?.user;
      if (!user) { setLoading(false); return; }

      const { data, error } = await supabase
        .from("test_submissions")
        .select("*")
        .eq("user_id", user.id)
        .eq("test_type", "ged")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) console.error("Could not load GED review data:", error);
      setSub(data ?? null);
      setLoading(false);
    };
    load();
  }, []);

  const handleDownloadReport = () => {
    if (!sub) return;
    try {
      generateGedReport({
        studentName: sub.full_name ?? "Student",
        studentEmail: sub.email ?? undefined,
        testDate: new Date(sub.created_at).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric" }),
        questions: sub.questions ?? [],
        answers: sub.answers ?? {},
        durations: sub.durations ?? undefined,
      });
    } catch (e) {
      console.error(e);
      toast.error("Could not generate the report.");
    }
  };

  const handleGoHome = () => {
    localStorage.removeItem("activeStudent");
    router.push("/");
  };

  // ── Guards ──────────────────────────────────────────────
  if (loading) return <p className="text-center mt-20 text-gray-400">Loading your GED review...</p>;

  if (!sub) return (
    <div className="text-center mt-20">
      <p className="text-red-500 mb-4">No GED review data found.</p>
      <button onClick={() => router.push("/")}
        className="px-6 py-2.5 bg-[#7FB509] hover:bg-[#6a9a07] text-white font-bold text-sm rounded-full cursor-pointer transition-colors">
        Back to Home
      </button>
    </div>
  );

  // ── Compute per-section results from the stored submission ──────────────
  // Prefer section tags so full mocks / practice sets never drop questions.
  const grouped = bankReviewSections(
    "ged",
    (sub.questions ?? []) as ReviewQuestion[]
  );
  const sectionResults = (
    grouped.length
      ? grouped
      : GED_SECTIONS.map((sec) => ({
          key: sec.key,
          label: GED_SECTION_LABELS[sec.key],
          qs: [] as ReviewQuestion[],
        }))
  ).map((sec) => {
    const qs = sec.qs;
    const correct = qs.filter((q) =>
      isReviewAnswerCorrect(q, sub.answers ?? {})
    ).length;
    return {
      key: sec.key as GEDSectionKey | string,
      label: sec.label,
      qs,
      correct,
      total: qs.length,
    };
  });

  const totalCorrect = sectionResults.reduce((s, r) => s + r.correct, 0);
  const totalQuestions = sectionResults.reduce((s, r) => s + r.total, 0);
  const overall = sub.overall_score != null ? Math.round(sub.overall_score) : (totalQuestions ? Math.round((totalCorrect / totalQuestions) * 100) : 0);

  const scoreOf = (key: string) =>
    key === "math" ? sub.math_score
    : key === "rla" ? sub.ela_score
    : key === "science" ? sub.science_score
    : key === "social" ? sub.social_studies_score
    : null;

  const statsStrip = [
    { label: "Score", val: `${overall}%`, cls: "text-gray-800" },
    { label: "Correct", val: `${totalCorrect} / ${totalQuestions}`, cls: "text-gray-800" },
    { label: "Total Time", val: fmtSec(sub.durations?.totalDuration), cls: "text-gray-800" },
    { label: "Math", val: fmtSec(sub.durations?.mathDuration), cls: "text-[#5a8508]" },
    { label: "RLA", val: fmtSec(sub.durations?.elaDuration), cls: "text-[#5a8508]" },
    { label: "Science", val: fmtSec(sub.durations?.scienceDuration), cls: "text-[#5a8508]" },
    { label: "Social Studies", val: fmtSec(sub.durations?.socialDuration), cls: "text-[#5a8508]" },
  ];

  return (
    <div className="min-h-screen bg-gray-50 pb-16 mt-12">

      {/* ── HEADER ── */}
      <div className="bg-white border-b border-gray-100 shadow-sm px-4 py-6 text-center">
        <span className="inline-block bg-[#7FB509] text-white text-lg font-bold uppercase tracking-widest px-4 py-1 rounded-full mb-3">
          Test Review
        </span>
        <h1 className="text-2xl font-extrabold text-gray-900">
          {(() => {
            const mode = (sub.durations as { assessment_mode?: string; mode?: string; mock_scope?: string } | null)?.assessment_mode
              || (sub.durations as { mode?: string } | null)?.mode
              || "diagnostic";
            const scope = (sub.durations as { mock_scope?: string } | null)?.mock_scope;
            if (mode === "practice") return "GED Practice Review";
            if (mode === "mock") return scope === "full" ? "GED Full Mock Review" : "GED Mock Review";
            return "GED Readiness Diagnostic";
          })()}
        </h1>
        <p className="text-sm text-gray-400 italic mt-1">Full Review</p>
      </div>

      <div className="max-w-6xl mx-auto px-4 pt-8">

        {/* ── SCORE CARDS — 4 sections ── */}
        <div className="grid grid-cols-2 gap-4 mb-8">
          {GED_SECTIONS.map((sec) => {
            const r = sectionResults.find((x) => x.key === sec.key);
            const taken = (r?.total ?? 0) > 0;
            const stored = scoreOf(sec.key);
            const score = taken
              ? (stored != null
                  ? Math.round(stored)
                  : Math.round(((r?.correct ?? 0) / (r?.total ?? 1)) * 100))
              : null;
            return (
              <div
                key={sec.key}
                className={`bg-white rounded-2xl border shadow-sm p-5 text-center transition-transform duration-200 ${
                  taken
                    ? "border-gray-100 hover:-translate-y-1 cursor-pointer"
                    : "border-dashed border-gray-200 bg-gray-50/80"
                }`}
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl mx-auto mb-3 ${
                    taken ? "bg-[#f0fce8]" : "bg-gray-100"
                  }`}
                >
                  {SECTION_EMOJI[sec.key]}
                </div>
                <p
                  className={`text-xs font-extrabold uppercase tracking-widest mb-1 ${
                    taken ? "text-[#5a8508]" : "text-gray-400"
                  }`}
                >
                  {GED_SECTION_LABELS[sec.key]}
                </p>
                {taken ? (
                  <>
                    <p className="text-3xl font-extrabold text-[#5a8508] leading-none">{score}%</p>
                    <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#7FB509] transition-all duration-700"
                        style={{ width: `${score}%` }}
                      />
                    </div>
                  </>
                ) : (
                  <>
                    <p className="text-base font-bold text-gray-400 leading-snug mt-1">Not selected</p>
                    <p className="text-[11px] text-gray-400 mt-1">This section wasn&apos;t part of this attempt</p>
                  </>
                )}
              </div>
            );
          })}
        </div>

        {/* ── OVERALL ── */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-6 text-center mb-8">
          <p className="text-xs font-extrabold uppercase tracking-widest text-gray-400 mb-2">Overall Score</p>
          <p className="text-5xl font-extrabold text-gray-900">{overall}%</p>
          <div className="mt-3 h-2 rounded-full bg-gray-100 overflow-hidden max-w-xs mx-auto">
            <div className="h-full rounded-full bg-[#7FB509]" style={{ width: `${overall}%` }} />
          </div>
        </div>

        {/* ── STATS STRIP ── */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-8 flex flex-wrap justify-center gap-6 md:gap-10 text-center">
          {statsStrip.map(({ label, val, cls }) => (
            <div key={label}>
              <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-1">{label}</p>
              <p className={`text-lg font-extrabold ${cls}`}>{val}</p>
            </div>
          ))}
        </div>

        {/* ── SECTIONED QUESTIONS ── */}
        {sectionResults.map((r) =>
          r.total > 0 ? (
            <SectionBlock
              key={r.key}
              label={r.label}
              emoji={SECTION_EMOJI[r.key as GEDSectionKey] || "📝"}
              color={SECTION_COLOR[r.key as GEDSectionKey] || "green"}
              questions={r.qs}
              allQuestions={sub.questions ?? []}
              answers={sub.answers ?? {}}
            />
          ) : null
        )}

        {/* ── FOOTER BUTTONS ── */}
        <div className="flex justify-center gap-4 flex-wrap mt-4">
          <button
            onClick={handleDownloadReport}
            className="px-6 py-3 bg-white border border-gray-200 hover:border-[#7FB509] text-gray-700
                       font-bold rounded-full shadow-sm hover:shadow-md transition-all duration-200
                       cursor-pointer flex items-center gap-2">
            📄 Download Report
          </button>
          <button
            onClick={handleGoHome}
            className="px-6 py-3 bg-[#7FB509] hover:bg-[#6a9a07] text-white font-bold rounded-full shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer">
            🏠 Back to Home
          </button>
        </div>

      </div>
    </div>
  );
}