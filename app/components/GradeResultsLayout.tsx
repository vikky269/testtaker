'use client';

import { Outfit } from 'next/font/google';
import { BookOpen, Calculator, CheckCircle2, Download, FlaskConical, Home, RotateCcw } from 'lucide-react';
import { skillBand, type SkillBreakdown, type SkillDomainRow } from '@/app/utils/skillBreakdown';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

type Subject = 'math' | 'ela' | 'science';

const SUBJECTS: Record<Subject, { color: string; soft: string; text: string; Icon: typeof Calculator }> = {
  math: { color: '#4f46e5', soft: 'bg-indigo-50', text: 'text-indigo-600', Icon: Calculator },
  ela: { color: '#0d9488', soft: 'bg-teal-50', text: 'text-teal-700', Icon: BookOpen },
  science: { color: '#d97706', soft: 'bg-amber-50', text: 'text-amber-700', Icon: FlaskConical },
};

function bandClass(key: string) {
  if (key === 'strong') return 'bg-emerald-50 text-emerald-700';
  if (key === 'growing') return 'bg-amber-50 text-amber-700';
  return 'bg-rose-50 text-rose-700';
}

function Band({ band }: { band: { key: string; label: string } }) {
  return (
    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${bandClass(band.key)}`}>
      {band.label}
    </span>
  );
}

function Bar({ percent, color }: { percent: number; color: string }) {
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-neutral-100">
      <div className="h-full rounded-full" style={{ width: `${percent}%`, backgroundColor: color }} />
    </div>
  );
}

function ScoreRing({ percent }: { percent: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative mx-auto h-36 w-36">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="10" />
        {percent > 0 && (
          <circle
            cx="60"
            cy="60"
            r={r}
            fill="none"
            stroke="#b6e35a"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={`${(c * percent) / 100} ${c}`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-extrabold leading-none">{percent}%</span>
        <span className="mt-1.5 text-xs font-medium text-white/70">correct</span>
      </div>
    </div>
  );
}

function SubjectCard({
  subject,
  label,
  stats,
  rows,
}: {
  subject: Subject;
  label: string;
  stats: { correct: number; total: number; percent: number };
  rows: SkillDomainRow[];
}) {
  const { color, soft, text, Icon } = SUBJECTS[subject];
  return (
    <section className="rounded-3xl border border-black/[0.05] bg-white p-5 shadow-sm md:p-6">
      <div className="flex items-center gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${soft} ${text}`}>
          <Icon className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-neutral-900">{label}</h2>
          <p className="text-sm text-neutral-500">
            {stats.correct} of {stats.total} correct
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <span className={`text-2xl font-extrabold leading-none ${text}`}>{stats.percent}%</span>
          <Band band={skillBand(stats.percent)} />
        </div>
      </div>

      <div className="mt-4">
        <Bar percent={stats.percent} color={color} />
      </div>

      {rows.length > 0 && (
        <div className="mt-5 border-t border-neutral-100 pt-4">
          <h3 className="mb-3 text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-400">Skill areas</h3>
          <ul className="grid gap-3 sm:grid-cols-2">
            {rows.map((d) => (
              <li key={`${d.subject}-${d.domain}`} className="flex flex-col rounded-2xl bg-neutral-50 p-3">
                <p className="flex-1 text-sm font-semibold leading-snug text-neutral-800">{d.domain}</p>
                <div className="mt-2.5">
                  <Bar percent={d.percent} color={color} />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-medium text-neutral-500">
                    {d.correct} of {d.total} correct
                  </span>
                  <Band band={d.band} />
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export default function GradeResultsLayout({
  title,
  breakdown,
  studentName,
  region,
  onDownloadReport,
  onReview,
  onGoHome,
}: {
  title: string;
  breakdown: SkillBreakdown;
  studentName?: string;
  region: 'us' | 'uk';
  onDownloadReport?: () => void;
  onReview: () => void;
  onGoHome: () => void;
}) {
  const name = studentName?.trim() || 'Student';
  const dateLabel = new Date().toLocaleDateString(region === 'uk' ? 'en-GB' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });

  const subjects: { key: Subject; label: string }[] = [
    { key: 'math', label: 'Math' },
    { key: 'ela', label: 'Reading and language' },
    { key: 'science', label: 'Science' },
  ];

  const incorrect = Math.max(0, breakdown.total - breakdown.correct - breakdown.unanswered);

  return (
    <div
      className={`${outfit.className} min-h-[calc(100vh-65px)]`}
      style={{ background: 'linear-gradient(180deg, #f4f6f3 0%, #eef1ec 45%, #f7f8f6 100%)' }}
    >
      <div className="mx-auto grid max-w-[74rem] items-start gap-5 px-4 py-6 md:px-6 lg:grid-cols-[360px_minmax(0,1fr)] lg:py-8">
        <aside className="overflow-hidden rounded-3xl border border-black/[0.05] bg-white shadow-sm lg:[@media(min-height:760px)]:sticky lg:[@media(min-height:760px)]:top-[89px]">
          <div className="bg-gradient-to-br from-[#1f3a08] via-[#2f560c] to-[#4f7f0c] px-6 py-5 text-center text-white">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em]">
              <CheckCircle2 className="h-3.5 w-3.5" />
              Assessment complete
            </span>
            <h1 className="mt-3 text-2xl font-extrabold tracking-tight">All done!</h1>
            <p className="mt-1 text-sm font-medium capitalize text-white/80">{title}</p>
            <div className="my-4">
              <ScoreRing percent={breakdown.percent} />
            </div>
            <p className="text-lg font-bold">
              {breakdown.correct} <span className="font-medium text-white/70">/ {breakdown.total} questions</span>
            </p>
            <p className="mt-1 text-xs text-white/65">
              {name} · {dateLabel}
            </p>
          </div>

          <div className="p-4">
            <dl className="grid grid-cols-3 gap-2 text-center">
              {[
                { label: 'Correct', value: breakdown.correct, cls: 'bg-emerald-50 text-emerald-700' },
                { label: 'Incorrect', value: incorrect, cls: 'bg-rose-50 text-rose-700' },
                { label: 'Blank', value: breakdown.unanswered, cls: 'bg-neutral-100 text-neutral-600' },
              ].map((s) => (
                <div key={s.label} className={`flex flex-col-reverse rounded-2xl py-2.5 ${s.cls}`}>
                  <dt className="text-[11px] font-semibold">{s.label}</dt>
                  <dd className="text-xl font-extrabold leading-tight">{s.value}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-3 grid gap-2">
              <button
                type="button"
                onClick={onReview}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#7FB509] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6a9a07]"
              >
                <RotateCcw className="h-4 w-4" />
                Review assessment
              </button>
              {onDownloadReport && (
                <button
                  type="button"
                  onClick={onDownloadReport}
                  className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-[#7FB509] bg-[#f0fce8] px-5 py-2.5 text-sm font-semibold text-[#4d7206] transition-colors hover:bg-[#e3f6d3]"
                >
                  <Download className="h-4 w-4" />
                  Download report
                </button>
              )}
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-neutral-200 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-600 transition-colors hover:bg-neutral-50"
              >
                <Home className="h-4 w-4" />
                Back to home
              </button>
            </div>
          </div>
        </aside>

        <div className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-2 px-1">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#5a8508]">Your results</p>
              <h2 className="mt-0.5 text-xl font-bold text-neutral-900">Performance by subject</h2>
            </div>
            <Band band={breakdown.band} />
          </div>

          {subjects.map(({ key, label }) => {
            const stats = breakdown[key];
            if (!stats) return null;
            return (
              <SubjectCard
                key={key}
                subject={key}
                label={label}
                stats={stats}
                rows={breakdown.domains.filter((d) => d.subject === key)}
              />
            );
          })}

          <p className="px-1 text-xs text-neutral-500">
            This short check-in shows how the student did on these questions. It is not a full
            diagnosis or placement evaluation.
          </p>
        </div>
      </div>
    </div>
  );
}
