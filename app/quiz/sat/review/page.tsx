"use client";

// app/quiz/sat/review/page.tsx
// SAT review page — reads the latest test_submissions row for this student
// (test_type='sat'). Note: unlike the randomizer, this page never imports
// the big question pools — a finished submission stores its own 98 question
// objects (drawn at attempt time), so review/report stay lightweight.

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, withTimeout } from "@/lib/supabaseClient";
import { toast } from "react-hot-toast";
import {
  PSAT_SECTIONS as SAT_SECTIONS,
  RW_TOTAL,
  MATH_TOTAL,
  MODULE_TITLE,
  type PSATModuleKey as SATModuleKey,
} from "@/app/data/pSatconfig";
import { SECTION_LABELS } from "@/lib/sat/types";
import { generatePsatReport as generateSatReport } from "@/app/utils/generatepSatReport";
import SectionBlock from "@/app/components/SectionBlock/SectionBlock";

interface SatSubmission {
  id: string;
  created_at: string;
  full_name: string | null;
  email: string | null;
  questions: { question: string; options: string[]; correctAnswer?: string; answer?: string; domain?: string; section?: string; id?: string }[];
  answers: Record<string, string>;
  math_score: number | null;
  ela_score: number | null; // Reading & Writing
  overall_score: number | null;
  durations: {
    totalDuration?: number; mathDuration?: number; elaDuration?: number;
    rw1Duration?: number; rw2Duration?: number; math1Duration?: number; math2Duration?: number;
  } | null;
}

const fmtSec = (s?: number) => {
  if (!s || s <= 0) return "—";
  const m = Math.floor(s / 60), sec = s % 60;
  return `${m}m ${sec}s`;
};

const SECTION_COLOR: Record<string, "indigo" | "emerald" | "amber"> = {
  rw1: "emerald", rw2: "emerald", rw: "emerald",
  math1: "indigo", math2: "indigo", math: "indigo",
};
const SECTION_EMOJI: Record<string, string> = {
  rw1: "📖", rw2: "📖", rw: "📖",
  math1: "🔢", math2: "🔢", math: "🔢",
};

function isAnswerCorrect(
  q: {
    question: string;
    correctAnswer?: string;
    answer?: string;
    id?: string;
    options?: string[];
  },
  answers: Record<string, string>
) {
  const raw = (q.id ? answers?.[q.id] : undefined) ?? answers?.[q.question];
  if (raw == null || raw === '') return false;
  const want = q.correctAnswer || q.answer;
  if (!want) return false;

  let given = String(raw);
  if (/^[A-D]$/i.test(given.trim()) && q.options?.length) {
    const L = given.trim().toUpperCase();
    const opt = q.options.find((o) => o === L || o.startsWith(`${L}.`) || o.startsWith(`${L} `));
    if (opt) given = opt.startsWith(`${L}.`) || opt.startsWith(`${L} `) ? opt : `${L}. ${opt}`;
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

function getReadinessBand(correct: number, total: number): { label: string; desc: string; colorClass: string } {
  const pct = total > 0 ? (correct / total) * 100 : 0;
  if (pct >= 85)
    return { label: "Strong", desc: "On track for competitive Digital SAT performance.", colorClass: "text-emerald-700" };
  if (pct >= 70)
    return { label: "Proficient", desc: "Solid command — tighten missed domains.", colorClass: "text-blue-700" };
  if (pct >= 50)
    return { label: "Developing", desc: "Review core skills before another timed mock.", colorClass: "text-amber-700" };
  if (pct >= 30)
    return { label: "Emerging", desc: "Build foundations with targeted practice sets.", colorClass: "text-orange-700" };
  return { label: "Foundational", desc: "Foundational review recommended before timed practice.", colorClass: "text-red-700" };
}

export default function SatReviewPage() {
  const router = useRouter();
  const [sub, setSub] = useState<SatSubmission | null>(null);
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
        .eq("test_type", "sat")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) console.error("Could not load SAT review data:", error);
      setSub(data ?? null);
      setLoading(false);
    };
    load();
  }, []);

  const handleDownloadReport = () => {
    if (!sub) return;
    try {
      generateSatReport({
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

  if (loading) return <p className="text-center mt-20 text-gray-400">Loading your SAT review...</p>;

  if (!sub) return (
    <div className="text-center mt-20">
      <p className="text-red-500 mb-4">No SAT review data found.</p>
      <button onClick={() => router.push("/")}
        className="px-6 py-2.5 bg-[#7FB509] hover:bg-[#6a9a07] text-white font-bold text-sm rounded-full cursor-pointer transition-colors">
        Back to Home
      </button>
    </div>
  );

  const allQs = sub.questions ?? [];
  const hasSections = allQs.some((q) => q.section);
  const sectionResults = hasSections
    ? (["rw1", "rw2", "math1", "math2", "rw", "math"] as const)
        .map((key) => {
          const qs = allQs.filter((q) => q.section === key);
          const correct = qs.filter((q) => isAnswerCorrect(q, sub.answers ?? {})).length;
          return {
            key,
            label:
              (SECTION_LABELS as Record<string, string>)[key] ||
              (MODULE_TITLE as Record<string, string>)[key] ||
              key,
            qs,
            correct,
            total: qs.length,
          };
        })
        .filter((r) => r.total > 0)
    : SAT_SECTIONS.map((sec) => {
        const qs = allQs.slice(sec.start, sec.end);
        const correct = qs.filter((q) => isAnswerCorrect(q, sub.answers ?? {})).length;
        return { key: sec.key as SATModuleKey, label: sec.label, qs, correct, total: qs.length };
      });

  const totalCorrect = sectionResults.reduce((s, r) => s + r.correct, 0);
  const totalQ = allQs.length || 98;
  const rwQs = sectionResults.filter((r) => String(r.key).startsWith("rw"));
  const mathQs = sectionResults.filter((r) => String(r.key).startsWith("math"));
  const rwCorrect = rwQs.reduce((s, r) => s + r.correct, 0);
  const mathCorrect = mathQs.reduce((s, r) => s + r.correct, 0);
  const rwTotal = rwQs.reduce((s, r) => s + r.total, 0) || RW_TOTAL;
  const mathTotal = mathQs.reduce((s, r) => s + r.total, 0) || MATH_TOTAL;
  const rwScore = sub.ela_score != null ? Math.round(sub.ela_score) : 0;
  const mathScore = sub.math_score != null ? Math.round(sub.math_score) : 0;
  const band = getReadinessBand(totalCorrect, totalQ);

  const statsStrip = [
    { label: "Score", val: `${Math.round(sub.overall_score ?? 0)}%`, cls: "text-gray-800" },
    { label: "Correct", val: `${totalCorrect} / ${totalQ}`, cls: "text-gray-800" },
    { label: "Total Time", val: fmtSec(sub.durations?.totalDuration), cls: "text-gray-800" },
    { label: "R&W Time", val: fmtSec(sub.durations?.elaDuration), cls: "text-emerald-600" },
    { label: "Math Time", val: fmtSec(sub.durations?.mathDuration), cls: "text-indigo-600" },
  ];

  return (
    <div className="min-h-screen bg-gray-50 pb-16 mt-12">
      <div className="bg-white border-b border-gray-100 shadow-sm px-4 py-6 text-center">
        <span className="inline-block bg-indigo-600 text-white text-lg font-bold uppercase tracking-widest px-4 py-1 rounded-full mb-3">
          Test Review
        </span>
        <h1 className="text-2xl font-extrabold text-gray-900">SAT Practice Review</h1>
        <p className={`text-sm font-semibold mt-1 ${band.colorClass}`}>{band.label} — {band.desc}</p>
      </div>

      <div className="max-w-6xl mx-auto px-4 pt-8">

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-8">
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 text-center hover:-translate-y-1 transition-transform duration-200">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 flex items-center justify-center text-xl mx-auto mb-3">📖</div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-emerald-400 mb-1">Reading & Writing</p>
            <p className="text-4xl font-extrabold text-emerald-600 leading-none">{rwScore}%</p>
            <p className="text-xs text-gray-400 mt-1">{rwCorrect} / {rwTotal} correct</p>
            <div className="mt-3 h-1.5 rounded-full bg-emerald-100 overflow-hidden">
              <div className="h-full rounded-full bg-emerald-500 transition-all duration-700" style={{ width: `${rwScore}%` }} />
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 text-center hover:-translate-y-1 transition-transform duration-200">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 flex items-center justify-center text-xl mx-auto mb-3">🔢</div>
            <p className="text-xs font-extrabold uppercase tracking-widest text-indigo-400 mb-1">Mathematics</p>
            <p className="text-4xl font-extrabold text-indigo-600 leading-none">{mathScore}%</p>
            <p className="text-xs text-gray-400 mt-1">{mathCorrect} / {mathTotal} correct</p>
            <div className="mt-3 h-1.5 rounded-full bg-indigo-100 overflow-hidden">
              <div className="h-full rounded-full bg-indigo-500 transition-all duration-700" style={{ width: `${mathScore}%` }} />
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-8 text-center">
          <p className="text-xs font-extrabold uppercase tracking-widest text-gray-400 mb-1">
            SAT Readiness · {totalCorrect} / {totalQ} correct
          </p>
          <p className={`text-2xl font-extrabold ${band.colorClass}`}>{band.label}</p>
        </div>

        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-8 flex flex-wrap justify-center gap-6 md:gap-12 text-center">
          {statsStrip.map(({ label, val, cls }) => (
            <div key={label}>
              <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-1">{label}</p>
              <p className={`text-lg font-extrabold ${cls}`}>{val}</p>
            </div>
          ))}
        </div>

        {sectionResults.map((r) => (
          <SectionBlock
            key={r.key}
            label={r.label}
            emoji={SECTION_EMOJI[r.key]}
            color={SECTION_COLOR[r.key]}
            questions={r.qs}
            allQuestions={sub.questions ?? []}
            answers={sub.answers ?? {}}
          />
        ))}

        <div className="flex justify-center gap-4 flex-wrap mt-4">
          <button onClick={handleDownloadReport}
            className="px-6 py-3 bg-white border border-gray-200 hover:border-indigo-300 text-gray-700
                       font-bold rounded-full shadow-sm hover:shadow-md transition-all duration-200
                       cursor-pointer flex items-center gap-2">
            📄 Download Report
          </button>
          <button onClick={handleGoHome}
            className="px-6 py-3 bg-[#7FB509] hover:bg-[#6a9a07] text-white font-bold rounded-full shadow-sm hover:shadow-md transition-all duration-200 cursor-pointer">
            🏠 Back to Home
          </button>
        </div>
      </div>
    </div>
  );
}