'use client';

// app/admin/dashboard/ged-results/page.tsx
// Admin review of GED submissions (diagnostic / practice / mock) — full Q&A
// review + report download generated on demand from stored questions/answers.

import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabaseClient';
import { toast } from 'react-hot-toast';
import { GED_SECTIONS, GED_SECTION_LABELS, questionsForGedSection } from '@/app/data/geddata';
import { generateGedReport } from '@/app/utils/generateGedReport';
import MathHtml from '@/app/components/MathHtml';

type GedModeFilter = 'all' | 'diagnostic' | 'practice' | 'mock';

interface GedSubmission {
  id: string;
  created_at: string;
  full_name: string | null;
  email: string | null;
  grade: string | null;
  questions: { question: string; options: string[]; correctAnswer?: string; answer?: string; section?: string }[];
  answers: Record<string, string>;
  math_score: number | null;
  ela_score: number | null;       // RLA
  science_score: number | null;
  social_studies_score: number | null;
  overall_score: number | null;
  durations: any;
}

const MODE_LABELS: Record<'diagnostic' | 'practice' | 'mock', string> = {
  diagnostic: 'Diagnostic',
  practice: 'Practice',
  mock: 'Mock',
};

function submissionMode(sub: GedSubmission): 'diagnostic' | 'practice' | 'mock' {
  const raw = sub.durations?.assessment_mode || sub.durations?.mode || 'diagnostic';
  if (raw === 'practice' || raw === 'mock') return raw;
  return 'diagnostic';
}

function mockScopeLabel(sub: GedSubmission): string {
  const mode = submissionMode(sub);
  if (mode !== 'mock') return MODE_LABELS[mode];
  const scope = sub.durations?.mock_scope;
  if (scope === 'full') return 'Full Mock';
  if (scope === 'single') return 'Mock';
  // Heuristic for older rows
  const qCount = sub.questions?.length ?? 0;
  return qCount >= 100 ? 'Full Mock' : 'Mock';
}

function sectionTaken(
  sub: GedSubmission,
  key: 'math' | 'rla' | 'science' | 'social'
): boolean {
  if (questionsForGedSection(sub.questions ?? [], key).length > 0) return true;
  const topics = sub.durations?.topicBreakdown as
    | Array<{ section: string; total: number }>
    | undefined;
  if (topics?.some((t) => t.section === key && t.total > 0)) return true;
  // Diagnostic always includes all four even if questions lack section tags
  return submissionMode(sub) === 'diagnostic' && (sub.questions?.length ?? 0) >= 70;
}

function fmtSectionScore(
  sub: GedSubmission,
  key: 'math' | 'rla' | 'science' | 'social',
  score: number | null
): string {
  if (!sectionTaken(sub, key)) return 'Not selected';
  return score != null ? `${Math.round(score)}%` : '—';
}

const fmtDate = (d: string) =>
  new Date(d).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

const fmtTime = (s?: number | null) =>
  s != null && s > 0 ? `${Math.floor(s / 60)}m ${Math.round(s % 60)}s` : '—';

const studentAnswer = (
  q: { id?: string; question: string },
  answers: Record<string, string>
) => answers?.[q.question] ?? (q.id ? answers?.[q.id] : undefined);

const isCorrect = (
  q: { id?: string; question: string; correctAnswer?: string; answer?: string },
  answers: Record<string, string>
) => {
  const given = studentAnswer(q, answers);
  const want = q.correctAnswer || q.answer;
  if (!given || !want) return false;
  return given === want || String(given).startsWith(`${want}.`) || String(want).startsWith(`${given}.`);
};

export default function GedResultsPage() {
  const [subs, setSubs] = useState<GedSubmission[]>([]);
  const [filtered, setFiltered] = useState<GedSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<GedModeFilter>('all');
  const [actionsTarget, setActionsTarget] = useState<GedSubmission | null>(null);
  const [viewTarget, setViewTarget] = useState<GedSubmission | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GedSubmission | null>(null);
  const [deleting, setDeleting] = useState(false);

  const modeCounts = useMemo(() => {
    const counts = { diagnostic: 0, practice: 0, mock: 0 };
    for (const s of subs) counts[submissionMode(s)] += 1;
    return counts;
  }, [subs]);

  useEffect(() => {
    const load = async () => {
      const { data, error } = await supabase
        .from('test_submissions')
        .select('*')
        .eq('test_type', 'ged')
        .order('created_at', { ascending: false });
      if (!error && data) { setSubs(data); setFiltered(data); }
      setLoading(false);
    };
    load();
  }, []);

  useEffect(() => {
    let out = [...subs];
    if (modeFilter !== 'all') {
      out = out.filter((s) => submissionMode(s) === modeFilter);
    }
    if (search) {
      const q = search.toLowerCase();
      out = out.filter(s =>
        (s.full_name ?? '').toLowerCase().includes(q) ||
        (s.email ?? '').toLowerCase().includes(q)
      );
    }
    setFiltered(out);
  }, [subs, search, modeFilter]);

  const handleDownload = (sub: GedSubmission) => {
    try {
      generateGedReport({
        studentName: sub.full_name ?? 'Student',
        studentEmail: sub.email ?? undefined,
        testDate: fmtDate(sub.created_at),
        questions: sub.questions ?? [],
        answers: sub.answers ?? {},
        durations: sub.durations,
      });
    } catch (e) {
      console.error(e);
      toast.error('Could not generate the GED report.');
    }
  };


const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const { data, error } = await supabase
      .from('test_submissions').delete().eq('id', deleteTarget.id).select('id');
    setDeleting(false);

    if (error) {
      console.error(error);
      toast.error('Failed to delete. Check permissions and try again.');
      return;
    }
    if (!data || data.length === 0) {
      toast.error('Delete was blocked by a permissions rule — nothing was removed. Contact the developer.');
      return;
    }

    toast.success(`${deleteTarget.full_name}'s GED result deleted.`);
    setSubs(prev => prev.filter(s => s.id !== deleteTarget.id));
    setDeleteTarget(null);
  };



  if (loading) return <div className="p-8 text-gray-500">Loading GED submissions...</div>;

  return (
    <div className="max-w-7xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">GED Assessments</h1>
        <p className="text-sm text-gray-500 mt-1">
          All GED submissions — diagnostic, practice, and mock. Diagnostics also appear in Pending Evaluations for recommendations.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        {[
          { label: 'Total', val: subs.length },
          { label: 'Diagnostic', val: modeCounts.diagnostic },
          { label: 'Practice', val: modeCounts.practice },
          { label: 'Mock', val: modeCounts.mock },
        ].map(({ label, val }) => (
          <div key={label} className="bg-white rounded-2xl p-4 text-center border border-gray-100">
            <p className="text-2xl font-extrabold text-gray-800">{val}</p>
            <p className="text-xs text-gray-400 mt-0.5">{label}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row gap-3 mb-5">
        <div className="relative flex-1 max-w-md">
          <input type="text" placeholder="Search by name or email..." value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-500 bg-white" />
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
        <div className="flex flex-wrap gap-2">
          {([
            ['all', 'All'],
            ['diagnostic', 'Diagnostic'],
            ['practice', 'Practice'],
            ['mock', 'Mock'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setModeFilter(id)}
              className={`px-3 py-2 text-xs font-bold rounded-xl border cursor-pointer transition-colors ${
                modeFilter === id
                  ? 'border-[#7FB509] bg-[#f0fce8] text-[#5a8508]'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100">
                {['#', 'STUDENT', 'MODE', 'OVERALL', 'MATH', 'RLA', 'SCIENCE', 'SOCIAL', 'DATE', 'ACTIONS'].map(h => (
                  <th key={h} className="px-3 py-3 text-left text-[11px] font-medium uppercase tracking-wide text-gray-400 whitespace-nowrap">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr><td colSpan={10} className="text-center py-12 text-gray-400 text-sm">No GED submissions yet.</td></tr>
              ) : filtered.map((s, idx) => {
                const mode = submissionMode(s);
                return (
                <tr
                  key={s.id}
                  className="border-b border-gray-50 hover:bg-gray-50 transition-colors cursor-pointer"
                  onClick={() => setActionsTarget(s)}
                >
                  <td className="px-3 py-3 text-gray-400 text-xs">{idx + 1}</td>
                  <td className="px-3 py-3">
                    <p className="font-semibold text-gray-900 text-sm">{s.full_name}</p>
                    <p className="text-xs text-gray-400">{s.email}</p>
                  </td>
                  <td className="px-3 py-3">
                    <span className={`inline-flex text-[10px] font-bold uppercase tracking-wide px-2 py-1 rounded-lg ${
                      mode === 'practice'
                        ? 'bg-sky-50 text-sky-700'
                        : mode === 'mock'
                          ? 'bg-violet-50 text-violet-700'
                          : 'bg-[#f0fce8] text-[#5a8508]'
                    }`}>
                      {mockScopeLabel(s)}
                    </span>
                  </td>
                  <td className="px-3 py-3 font-bold text-gray-900">{s.overall_score != null ? `${Math.round(s.overall_score)}%` : '—'}</td>
                  <td className={`px-3 py-3 ${sectionTaken(s, 'math') ? 'text-gray-700' : 'text-gray-400 text-xs'}`}>{fmtSectionScore(s, 'math', s.math_score)}</td>
                  <td className={`px-3 py-3 ${sectionTaken(s, 'rla') ? 'text-gray-700' : 'text-gray-400 text-xs'}`}>{fmtSectionScore(s, 'rla', s.ela_score)}</td>
                  <td className={`px-3 py-3 ${sectionTaken(s, 'science') ? 'text-gray-700' : 'text-gray-400 text-xs'}`}>{fmtSectionScore(s, 'science', s.science_score)}</td>
                  <td className={`px-3 py-3 ${sectionTaken(s, 'social') ? 'text-gray-700' : 'text-gray-400 text-xs'}`}>{fmtSectionScore(s, 'social', s.social_studies_score)}</td>
                  <td className="px-3 py-3 text-xs text-gray-400 whitespace-nowrap">{fmtDate(s.created_at)}</td>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActionsTarget(s);
                      }}
                      className="w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer transition-colors"
                    >
                      <svg className="w-4.5 h-4.5" fill="currentColor" viewBox="0 0 24 24">
                        <circle cx="12" cy="5" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="12" cy="19" r="1.8" />
                      </svg>
                    </button>
                  </td>
                </tr>
              );})}
            </tbody>
          </table>
        </div>
      </div>

      {/* Actions modal — same pattern as Pending Evaluations */}
      {actionsTarget && (() => {
        const row = actionsTarget;
        const mode = submissionMode(row);
        const actions = [
          {
            key: 'view',
            title: 'View Test Result',
            desc: 'Score summary, topics, and full question review',
            icon: '📊',
            tone: 'bg-[#eef8d4] border-[#d8e8b8] hover:bg-[#e4f3b8]',
            onClick: () => {
              setViewTarget(row);
              setActionsTarget(null);
            },
          },
          {
            key: 'download',
            title: 'Download Report',
            desc: 'Generate the student GED PDF report',
            icon: '📄',
            tone: 'bg-sky-50 border-sky-100 hover:bg-sky-100',
            onClick: () => {
              handleDownload(row);
              setActionsTarget(null);
            },
          },
          {
            key: 'delete',
            title: 'Delete',
            desc: 'Permanently remove this GED submission',
            icon: '🗑️',
            tone: 'bg-rose-50 border-rose-100 hover:bg-rose-100',
            danger: true,
            onClick: () => {
              setDeleteTarget(row);
              setActionsTarget(null);
            },
          },
        ] as const;

        return (
          <div
            className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/50 backdrop-blur-sm"
            onClick={() => setActionsTarget(null)}
          >
            <div
              className="bg-white w-full sm:max-w-md sm:rounded-3xl rounded-t-3xl shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 pt-5 pb-4 border-b border-[#eef2ea]">
                <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-gray-200 sm:hidden" />
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-[#e8f5c0] text-sm font-bold flex items-center justify-center text-[#3a5a09] flex-shrink-0">
                      {(row.full_name || 'S').charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">
                        Result actions
                      </p>
                      <h2 className="text-lg font-bold text-[#1a2e05] truncate">{row.full_name}</h2>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          mode === 'practice'
                            ? 'bg-sky-50 text-sky-700'
                            : mode === 'mock'
                              ? 'bg-violet-50 text-violet-700'
                              : 'bg-[#e8f5c0] text-[#3a5a09]'
                        }`}>
                          {mockScopeLabel(row)}
                        </span>
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#f0f4ec] text-gray-600">
                          GED
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e8f5c0] text-[#3a5a09]">
                          {row.overall_score != null ? `${Math.round(row.overall_score)}%` : '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionsTarget(null)}
                    className="w-8 h-8 rounded-full hover:bg-gray-100 text-gray-400 cursor-pointer flex items-center justify-center flex-shrink-0"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="p-4 space-y-2.5">
                {actions.map((a) => (
                  <button
                    key={a.key}
                    type="button"
                    onClick={a.onClick}
                    className={`w-full flex items-start gap-3 rounded-2xl border px-4 py-3.5 text-left cursor-pointer transition-all ${a.tone}`}
                  >
                    <span className="text-xl leading-none mt-0.5">{a.icon}</span>
                    <span className="min-w-0">
                      <span
                        className={`block text-sm font-bold ${
                          'danger' in a && a.danger ? 'text-rose-700' : 'text-[#1a2e05]'
                        }`}
                      >
                        {a.title}
                      </span>
                      <span className="block text-xs text-gray-500 mt-0.5">{a.desc}</span>
                    </span>
                  </button>
                ))}
              </div>

              <div className="px-4 pb-5">
                <button
                  type="button"
                  onClick={() => setActionsTarget(null)}
                  className="w-full py-2.5 rounded-xl border border-[#e4ebe0] text-sm font-semibold text-gray-600 hover:bg-[#f7faf5] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* View Test Result modal */}
      {viewTarget && (() => {
        const mode = submissionMode(viewTarget);
        const topics = (viewTarget.durations?.topicBreakdown || []) as Array<{
          section: string;
          topic: string;
          correct: number;
          total: number;
          percent: number;
        }>;
        const totalTime =
          viewTarget.durations?.totalDuration ??
          ((viewTarget.durations?.mathDuration || 0) +
            (viewTarget.durations?.elaDuration || 0) +
            (viewTarget.durations?.scienceDuration || 0) +
            (viewTarget.durations?.socialDuration || 0));

        return (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
            <div className="bg-white rounded-3xl shadow-2xl w-full max-w-4xl max-h-[92vh] overflow-y-auto">
              <div className="flex items-start justify-between gap-3 px-6 pt-6 pb-4 border-b border-[#eef2ea] sticky top-0 bg-white rounded-t-3xl z-10">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#e8f5c0] flex items-center justify-center text-sm font-bold text-[#3a5a09] flex-shrink-0">
                    {(viewTarget.full_name || 'S').charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">
                      Test result details
                    </p>
                    <h2 className="text-lg font-bold text-[#1a2e05] truncate">{viewTarget.full_name}</h2>
                    <p className="text-xs text-gray-400 truncate">{viewTarget.email}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        mode === 'practice'
                          ? 'bg-sky-50 text-sky-700'
                          : mode === 'mock'
                            ? 'bg-violet-50 text-violet-700'
                            : 'bg-[#e8f5c0] text-[#3a5a09]'
                      }`}>
                        {mockScopeLabel(viewTarget)}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#f0f4ec] text-gray-600">
                        GED
                      </span>
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#f0f4ec] text-gray-600">
                        {fmtDate(viewTarget.created_at)} · Time {fmtTime(totalTime)}
                      </span>
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  <button
                    type="button"
                    onClick={() => handleDownload(viewTarget)}
                    className="text-xs font-bold bg-[#1a2e05] hover:bg-[#2a4a09] text-white px-3 py-2 rounded-xl cursor-pointer transition-colors"
                  >
                    Download Report
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewTarget(null)}
                    className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100 cursor-pointer text-gray-400 text-lg"
                  >
                    ✕
                  </button>
                </div>
              </div>

              <div className="px-6 py-5 space-y-5">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { label: 'Overall', key: null as 'math' | 'rla' | 'science' | 'social' | null, value: viewTarget.overall_score },
                    { label: 'Math', key: 'math' as const, value: viewTarget.math_score },
                    { label: 'RLA', key: 'rla' as const, value: viewTarget.ela_score },
                    { label: 'Science', key: 'science' as const, value: viewTarget.science_score },
                    { label: 'Social', key: 'social' as const, value: viewTarget.social_studies_score },
                  ].map((item) => {
                    const taken = item.key == null || sectionTaken(viewTarget, item.key);
                    return (
                      <div
                        key={item.label}
                        className={`rounded-xl px-3 py-2.5 ${
                          taken ? 'bg-[#f7faf5]' : 'bg-gray-50 border border-dashed border-gray-200'
                        }`}
                      >
                        <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">{item.label}</p>
                        {taken ? (
                          <p className="text-lg font-extrabold text-[#1a2e05] mt-0.5">
                            {item.value != null ? `${Math.round(item.value)}%` : '—'}
                          </p>
                        ) : (
                          <p className="text-xs font-bold text-gray-400 mt-1.5 leading-snug">Not selected</p>
                        )}
                      </div>
                    );
                  })}
                </div>

                {topics.length > 0 && (
                  <div className="rounded-2xl border border-[#eef2ea] overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#eef2ea] bg-[#f7faf5]">
                      <h3 className="text-sm font-bold text-[#1a2e05]">Topic breakdown</h3>
                      <p className="text-xs text-gray-400 mt-0.5">Weakest topics first</p>
                    </div>
                    <div className="divide-y divide-[#eef2ea]">
                      {topics.slice(0, 16).map((t) => (
                        <div key={`${t.section}-${t.topic}`} className="px-4 py-3 flex items-center gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-[#1a2e05] truncate">{t.topic}</p>
                            <p className="text-[11px] text-gray-400 uppercase tracking-wide">
                              {t.section} · {t.correct}/{t.total}
                            </p>
                          </div>
                          <p className="text-sm font-bold text-[#5a8508] tabular-nums">{t.percent}%</p>
                          <div className="w-20 h-1.5 rounded-full bg-gray-100 overflow-hidden">
                            <div className="h-full rounded-full bg-[#7FB509]" style={{ width: `${t.percent}%` }} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="rounded-2xl border border-[#eef2ea] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[#eef2ea] bg-[#f7faf5]">
                    <h3 className="text-sm font-bold text-[#1a2e05]">Question review</h3>
                    <p className="text-xs text-gray-400 mt-0.5">
                      Student answers vs correct answers ({viewTarget.questions?.length || 0} questions)
                    </p>
                  </div>
                  <div className="px-4 py-4 space-y-6">
                    {GED_SECTIONS.map((sec) => {
                      const qs = questionsForGedSection(viewTarget.questions ?? [], sec.key);
                      if (!qs.length) return null;
                      return (
                        <div key={sec.key}>
                          <h4 className="text-xs font-bold text-[#1a2e05] uppercase tracking-wide mb-3">
                            {GED_SECTION_LABELS[sec.key]}
                          </h4>
                          <div className="space-y-3">
                            {qs.map((q, i) => {
                              const given = studentAnswer(q, viewTarget.answers ?? {});
                              const correct = q.correctAnswer || q.answer || '';
                              const answered = given != null && given !== '';
                              const right = isCorrect(q, viewTarget.answers ?? {});
                              return (
                                <div key={`${sec.key}-${i}`} className="rounded-xl border border-[#eef2ea] p-3.5">
                                  <div className="flex items-start gap-3">
                                    <span
                                      className={`mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white ${
                                        !answered ? 'bg-gray-300' : right ? 'bg-emerald-500' : 'bg-rose-500'
                                      }`}
                                    >
                                      {i + 1}
                                    </span>
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-2 mb-1.5">
                                        <span
                                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                            !answered
                                              ? 'bg-gray-100 text-gray-500'
                                              : right
                                                ? 'bg-emerald-50 text-emerald-700'
                                                : 'bg-rose-50 text-rose-700'
                                          }`}
                                        >
                                          {!answered ? 'Blank' : right ? 'Correct' : 'Incorrect'}
                                        </span>
                                      </div>
                                      <MathHtml
                                        as="div"
                                        text={q.question}
                                        className="text-sm font-semibold text-[#1a2e05] leading-snug"
                                      />
                                      <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
                                        <div className="rounded-xl bg-[#f7faf5] px-3 py-2">
                                          <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-1">
                                            Student answer
                                          </p>
                                          <p className={`font-semibold ${right ? 'text-emerald-700' : answered ? 'text-rose-700' : 'text-gray-400'}`}>
                                            {answered ? <MathHtml as="span" text={given!} /> : '—'}
                                          </p>
                                        </div>
                                        <div className="rounded-xl bg-[#f7faf5] px-3 py-2">
                                          <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-1">
                                            Correct answer
                                          </p>
                                          <p className="font-semibold text-[#1a2e05]">
                                            {correct ? <MathHtml as="span" text={correct} /> : '—'}
                                          </p>
                                        </div>
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {deleteTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 text-center">
            <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
              <svg className="w-7 h-7 text-red-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
                  d="M12 9v3.75m0 3.75h.008M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1.5">Delete this GED result?</h3>
            <p className="text-sm text-gray-500 mb-1">
              You&apos;re about to permanently delete
              <span className="font-semibold text-gray-800"> {deleteTarget.full_name}</span>&apos;s GED submission.
            </p>
            <p className="text-xs text-red-500 font-medium mb-5">This action cannot be undone.</p>
            <div className="flex gap-3">
              <button onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 border border-gray-200 text-gray-600 text-sm font-semibold rounded-xl hover:bg-gray-50 cursor-pointer transition-colors">
                Cancel
              </button>
              <button onClick={handleDelete} disabled={deleting}
                className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white text-sm font-bold rounded-xl cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed">
                {deleting ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}