'use client';

// Admin review of SSAT submissions (diagnostic / practice / mock) — actions modal routes to detail page.

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '@/lib/supabaseClient';
import { toast } from 'react-hot-toast';
import {
  fmtDate,
  fmtSubjectScore,
  levelLabel,
  modeLabel,
  subjectTaken,
  submissionMode,
  type SsatSubmission,
} from './shared';

type SsatModeFilter = 'all' | 'diagnostic' | 'practice' | 'mock';

export default function SsatResultsPage() {
  const router = useRouter();
  const [subs, setSubs] = useState<SsatSubmission[]>([]);
  const [filtered, setFiltered] = useState<SsatSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modeFilter, setModeFilter] = useState<SsatModeFilter>('all');
  const [actionsTarget, setActionsTarget] = useState<SsatSubmission | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SsatSubmission | null>(null);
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
        .eq('test_type', 'ssat')
        .order('created_at', { ascending: false });
      if (!error && data) {
        setSubs(data as SsatSubmission[]);
        setFiltered(data as SsatSubmission[]);
      }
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
      out = out.filter(
        (s) =>
          (s.full_name ?? '').toLowerCase().includes(q) ||
          (s.email ?? '').toLowerCase().includes(q)
      );
    }
    setFiltered(out);
  }, [subs, search, modeFilter]);

  const handleDownload = () => {
    toast('PDF report coming soon');
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    const { error } = await supabase.from('test_submissions').delete().eq('id', deleteTarget.id);
    setDeleting(false);
    if (error) {
      console.error(error);
      toast.error('Failed to delete. Check permissions and try again.');
      return;
    }
    toast.success(`${deleteTarget.full_name}'s SSAT result deleted.`);
    setSubs((prev) => prev.filter((s) => s.id !== deleteTarget.id));
    setDeleteTarget(null);
  };

  if (loading) return <div className="p-8 text-gray-500">Loading SSAT submissions...</div>;

  return (
    <div className="max-w-7xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900">SSAT Assessments</h1>
        <p className="text-sm text-gray-500 mt-1">
          All SSAT diagnostic, practice, and mock submissions. Archived here only — they do not appear in
          Pending Evaluations.
        </p>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <div className="bg-white rounded-2xl p-4 text-center border border-gray-100">
          <p className="text-2xl font-extrabold text-gray-800">{subs.length}</p>
          <p className="text-xs text-gray-400 mt-0.5">Total</p>
        </div>
        <div className="bg-white rounded-2xl p-4 text-center border border-gray-100">
          <p className="text-2xl font-extrabold text-gray-800">{modeCounts.diagnostic}</p>
          <p className="text-xs text-gray-400 mt-0.5">Diagnostic</p>
        </div>
        <div className="bg-white rounded-2xl p-4 text-center border border-gray-100">
          <p className="text-2xl font-extrabold text-gray-800">{modeCounts.practice}</p>
          <p className="text-xs text-gray-400 mt-0.5">Practice</p>
        </div>
        <div className="bg-white rounded-2xl p-4 text-center border border-gray-100">
          <p className="text-2xl font-extrabold text-gray-800">{modeCounts.mock}</p>
          <p className="text-xs text-gray-400 mt-0.5">Mock</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 mb-5">
        <div className="relative flex-1 max-w-md">
          <input
            type="text"
            placeholder="Search by name or email..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-2.5 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-green-500/20 focus:border-green-500 bg-white"
          />
          <svg
            className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>
        <div className="flex gap-1.5">
          {(
            [
              ['all', 'All'],
              ['diagnostic', 'Diagnostic'],
              ['practice', 'Practice'],
              ['mock', 'Mock'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setModeFilter(id)}
              className={`px-3.5 py-2 text-xs font-bold rounded-xl border cursor-pointer transition-colors ${
                modeFilter === id
                  ? 'border-[#7FB509] bg-[#f0fce8] text-[#5a8508]'
                  : 'border-gray-200 text-gray-600 hover:bg-gray-50'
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
                {[
                  '#',
                  'STUDENT',
                  'MODE',
                  'OVERALL',
                  'QUANTITATIVE',
                  'READING',
                  'VERBAL',
                  'DATE',
                  'ACTIONS',
                ].map((h) => (
                  <th
                    key={h}
                    className="px-3 py-3 text-left text-[11px] font-medium uppercase tracking-wide text-gray-400 whitespace-nowrap"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={9} className="text-center py-12 text-gray-400 text-sm">
                    No SSAT submissions yet.
                  </td>
                </tr>
              ) : (
                filtered.map((s, idx) => (
                  <tr
                    key={s.id}
                    className="border-b border-gray-50 hover:bg-gray-50 transition-colors"
                  >
                    <td className="px-3 py-3 text-gray-400 text-xs">{idx + 1}</td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-gray-900 text-sm">{s.full_name}</p>
                      <p className="text-xs text-gray-400">{s.email}</p>
                    </td>
                    <td className="px-3 py-3">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-[#5a8508] bg-[#f0fce8] px-2 py-1 rounded-lg">
                        {modeLabel(s)}
                        {levelLabel(s) ? ` · ${levelLabel(s)}` : ''}
                      </span>
                    </td>
                    <td className="px-3 py-3 font-bold text-gray-900">
                      {s.overall_score != null ? `${Math.round(s.overall_score)}%` : '—'}
                    </td>
                    <td
                      className={`px-3 py-3 ${
                        subjectTaken(s, 'quantitative') ? 'text-gray-700' : 'text-gray-400 text-xs'
                      }`}
                    >
                      {fmtSubjectScore(s, 'quantitative', s.math_score)}
                    </td>
                    <td
                      className={`px-3 py-3 ${
                        subjectTaken(s, 'reading') ? 'text-gray-700' : 'text-gray-400 text-xs'
                      }`}
                    >
                      {fmtSubjectScore(s, 'reading', s.ela_score)}
                    </td>
                    <td
                      className={`px-3 py-3 ${
                        subjectTaken(s, 'verbal') ? 'text-gray-700' : 'text-gray-400 text-xs'
                      }`}
                    >
                      {fmtSubjectScore(s, 'verbal', s.science_score)}
                    </td>
                    <td className="px-3 py-3 text-xs text-gray-400 whitespace-nowrap">
                      {fmtDate(s.created_at)}
                    </td>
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
                          <circle cx="12" cy="5" r="1.8" />
                          <circle cx="12" cy="12" r="1.8" />
                          <circle cx="12" cy="19" r="1.8" />
                        </svg>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {actionsTarget &&
        (() => {
          const row = actionsTarget;
          const mode = submissionMode(row);
          const label = `${modeLabel(row)}${levelLabel(row) ? ` · ${levelLabel(row)}` : ''}`;
          const actions = [
            {
              key: 'view',
              title: 'See Detailed Results',
              desc: 'Open the full assessment with scores, topics, and Q&A',
              icon: '📊',
              tone: 'bg-[#eef8d4] border-[#d8e8b8] hover:bg-[#e4f3b8]',
              onClick: () => {
                setActionsTarget(null);
                router.push(`/admin/dashboard/ssat-results/${row.id}`);
              },
            },
            {
              key: 'download',
              title: 'Download Report',
              desc: 'PDF report coming soon',
              icon: '📄',
              tone: 'bg-sky-50 border-sky-100 hover:bg-sky-100',
              onClick: () => {
                handleDownload();
                setActionsTarget(null);
              },
            },
            {
              key: 'delete',
              title: 'Delete',
              desc: 'Permanently remove this SSAT submission',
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
                        <h2 className="text-lg font-bold text-[#1a2e05] truncate">
                          {row.full_name}
                        </h2>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              mode === 'practice'
                                ? 'bg-sky-50 text-sky-700'
                                : 'bg-violet-50 text-violet-700'
                            }`}
                          >
                            {label}
                          </span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#f0f4ec] text-gray-600">
                            SSAT
                          </span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#e8f5c0] text-[#3a5a09]">
                            {row.overall_score != null
                              ? `${Math.round(row.overall_score)}%`
                              : '—'}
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

      {deleteTarget && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 text-center">
            <div className="w-14 h-14 rounded-full bg-red-50 flex items-center justify-center mx-auto mb-4">
              <svg
                className="w-7 h-7 text-red-500"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v3.75m0 3.75h.008M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            </div>
            <h3 className="text-lg font-bold text-gray-900 mb-1.5">Delete this SSAT result?</h3>
            <p className="text-sm text-gray-500 mb-1">
              You&apos;re about to permanently delete
              <span className="font-semibold text-gray-800"> {deleteTarget.full_name}</span>
              &apos;s SSAT submission.
            </p>
            <p className="text-xs text-red-500 font-medium mb-5">This action cannot be undone.</p>
            <div className="flex gap-3">
              <button
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 border border-gray-200 text-gray-600 text-sm font-semibold rounded-xl hover:bg-gray-50 cursor-pointer transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                disabled={deleting}
                className="flex-1 py-2.5 bg-red-500 hover:bg-red-600 text-white text-sm font-bold rounded-xl cursor-pointer transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {deleting ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
