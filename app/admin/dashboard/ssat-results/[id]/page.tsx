'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '@/lib/supabaseClient';
import MathHtml from '@/app/components/MathHtml';
import {
  fmtDate,
  fmtTime,
  isCorrect,
  levelLabel,
  modeLabel,
  questionsBySection,
  studentAnswer,
  subjectTaken,
  submissionMode,
  type SsatSubjectKind,
  type SsatSubmission,
} from '../shared';
import {
  formatSecondsShort,
  questionTimeSeconds,
  type QuestionTimings,
  type SsatTimingAvgs,
} from '@/lib/ssat/timing';
import BankFigure from '@/app/components/BankFigure';

export default function SsatDetailedResultPage() {
  const params = useParams();
  const router = useRouter();
  const id = typeof params?.id === 'string' ? params.id : '';

  const [sub, setSub] = useState<SsatSubmission | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    if (!id) {
      setLoading(false);
      setNotFound(true);
      return;
    }

    let cancelled = false;
    const load = async () => {
      const { data, error } = await supabase
        .from('test_submissions')
        .select('*')
        .eq('id', id)
        .eq('test_type', 'ssat')
        .maybeSingle();

      if (cancelled) return;
      if (error || !data) {
        console.error(error);
        setNotFound(true);
        setLoading(false);
        return;
      }
      setSub(data as SsatSubmission);
      setLoading(false);
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return <div className="p-8 text-gray-500">Loading detailed results...</div>;
  }

  if (notFound || !sub) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-center">
        <p className="text-red-600 font-semibold mb-2">SSAT result not found</p>
        <p className="text-sm text-gray-500 mb-5">
          This submission may have been deleted or the link is invalid.
        </p>
        <button
          type="button"
          onClick={() => router.push('/admin/dashboard/ssat-results')}
          className="px-5 py-2.5 rounded-xl bg-[#7FB509] hover:bg-[#6a9a07] text-white text-sm font-bold cursor-pointer"
        >
          Back to SSAT Assessments
        </button>
      </div>
    );
  }

  const mode = submissionMode(sub);
  const label = `${modeLabel(sub)}${levelLabel(sub) ? ` · ${levelLabel(sub)}` : ''}`;
  const topics = (sub.durations?.topicBreakdown || []) as Array<{
    section: string;
    topic: string;
    correct: number;
    total: number;
    percent: number;
  }>;
  const totalTime =
    sub.durations?.totalDuration ??
    ((sub.durations?.mathDuration || 0) +
      (sub.durations?.elaDuration || 0) +
      (sub.durations?.scienceDuration || 0));
  const questionTimings = (sub.durations?.questionTimings || {}) as QuestionTimings;
  const avgSecondsPerQuestion = (sub.durations?.avgSecondsPerQuestion ||
    null) as SsatTimingAvgs | null;
  const writingResponse =
    typeof sub.durations?.writingResponse === 'string' && sub.durations.writingResponse.trim()
      ? (sub.durations.writingResponse as string)
      : null;
  const rawScore =
    typeof sub.durations?.rawScore === 'number' ? (sub.durations.rawScore as number) : null;
  const timedCount = Object.values(questionTimings).filter((s) => Number(s) > 0).length;
  const sections = questionsBySection(sub);

  return (
    <div className="max-w-5xl mx-auto pb-12">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => router.push('/admin/dashboard/ssat-results')}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-gray-500 hover:text-[#1a2e05] cursor-pointer mb-3"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to SSAT Assessments
          </button>
          <div className="flex items-start gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[#e8f5c0] flex items-center justify-center text-sm font-bold text-[#3a5a09] flex-shrink-0">
              {(sub.full_name || 'S').charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-gray-400">
                Detailed results
              </p>
              <h1 className="text-2xl font-bold text-[#1a2e05] truncate">{sub.full_name}</h1>
              <p className="text-sm text-gray-400 truncate">{sub.email}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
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
                <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[#f0f4ec] text-gray-600">
                  {fmtDate(sub.created_at)} · Time {fmtTime(totalTime)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="space-y-5">
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'Overall', kind: null as SsatSubjectKind | null, value: sub.overall_score },
            { label: 'Quantitative', kind: 'quantitative' as const, value: sub.math_score },
            { label: 'Reading', kind: 'reading' as const, value: sub.ela_score },
            { label: 'Verbal', kind: 'verbal' as const, value: sub.science_score },
          ].map((item) => {
            const taken = item.kind == null || subjectTaken(sub, item.kind);
            return (
              <div
                key={item.label}
                className={`rounded-2xl px-4 py-3.5 border ${
                  taken
                    ? 'bg-white border-gray-100 shadow-sm'
                    : 'bg-gray-50 border-dashed border-gray-200'
                }`}
              >
                <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                  {item.label}
                </p>
                {taken ? (
                  <p className="text-2xl font-extrabold text-[#1a2e05] mt-1">
                    {item.value != null ? `${Math.round(item.value)}%` : '—'}
                  </p>
                ) : (
                  <p className="text-sm font-bold text-gray-400 mt-2">Not selected</p>
                )}
              </div>
            );
          })}
        </div>

        {rawScore != null && (
          <div className="rounded-2xl border border-gray-100 bg-white shadow-sm px-4 py-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
              Raw score
            </p>
            <p className="text-2xl font-extrabold text-[#1a2e05] mt-1 tabular-nums">
              {Number.isInteger(rawScore) ? rawScore : rawScore.toFixed(2)}
            </p>
            <p className="text-[11px] text-gray-400 mt-0.5">+1 correct, −0.25 incorrect, 0 blank</p>
          </div>
        )}

        <div className="rounded-2xl border border-[#dce8d4] bg-gradient-to-br from-[#f7fbf2] to-white shadow-sm p-5">
          <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5f8a08]">
                Timing insights
              </p>
              <h2 className="text-sm font-bold text-[#1a2e05]">Time spent on this assessment</h2>
            </div>
            {timedCount > 0 && (
              <p className="text-[11px] font-medium text-gray-400">
                Tracked on {timedCount} question{timedCount === 1 ? '' : 's'}
              </p>
            )}
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            <div className="rounded-xl bg-[#eef5e3] px-3 py-2.5 text-[#3a5a09]">
              <p className="text-[10px] font-bold uppercase tracking-wide opacity-70">Overall time</p>
              <p className="text-base font-extrabold mt-0.5">{fmtTime(totalTime)}</p>
            </div>
            <div className="rounded-xl border border-[#e8efe3] bg-white px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                Avg / question
              </p>
              <p className="text-base font-extrabold text-[#1a2e05] mt-0.5">
                {formatSecondsShort(avgSecondsPerQuestion?.overall)}
              </p>
            </div>
            <div className="rounded-xl border border-[#e8efe3] bg-white px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                Avg Quantitative
              </p>
              <p className="text-base font-extrabold text-[#1a2e05] mt-0.5">
                {formatSecondsShort(avgSecondsPerQuestion?.quantitative)}
              </p>
            </div>
            <div className="rounded-xl border border-[#e8efe3] bg-white px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                Avg Reading
              </p>
              <p className="text-base font-extrabold text-[#1a2e05] mt-0.5">
                {formatSecondsShort(avgSecondsPerQuestion?.reading)}
              </p>
            </div>
            <div className="rounded-xl border border-[#e8efe3] bg-white px-3 py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                Avg Verbal
              </p>
              <p className="text-base font-extrabold text-[#1a2e05] mt-0.5">
                {formatSecondsShort(avgSecondsPerQuestion?.verbal)}
              </p>
            </div>
          </div>
        </div>

        {writingResponse && (
          <div className="rounded-2xl border border-[#eef2ea] bg-white shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#eef2ea] bg-[#f7faf5]">
              <h2 className="text-sm font-bold text-[#1a2e05]">Writing sample</h2>
              <p className="text-xs text-gray-400 mt-0.5">
                {writingResponse.trim().split(/\s+/).filter(Boolean).length} words
              </p>
            </div>
            <div className="px-4 py-4">
              <p className="text-sm text-gray-700 leading-relaxed whitespace-pre-wrap">
                {writingResponse}
              </p>
            </div>
          </div>
        )}

        {topics.length > 0 && (
          <div className="rounded-2xl border border-[#eef2ea] bg-white shadow-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#eef2ea] bg-[#f7faf5]">
              <h2 className="text-sm font-bold text-[#1a2e05]">Topic breakdown</h2>
              <p className="text-xs text-gray-400 mt-0.5">
                Weakest topics first · {topics.length} topics ·{' '}
                {topics.reduce((n, t) => n + (t.correct || 0), 0)}/
                {topics.reduce((n, t) => n + (t.total || 0), 0)} correct
              </p>
            </div>
            <div className="divide-y divide-[#eef2ea] max-h-[28rem] overflow-y-auto">
              {topics.map((t) => (
                <div key={`${t.section}-${t.topic}`} className="px-4 py-3 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-[#1a2e05] truncate">{t.topic}</p>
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

        <div className="rounded-2xl border border-[#eef2ea] bg-white shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-[#eef2ea] bg-[#f7faf5]">
            <h2 className="text-sm font-bold text-[#1a2e05]">Full assessment review</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Student answers vs correct answers ({sub.questions?.length || 0} questions)
            </p>
          </div>
          <div className="px-4 py-4 space-y-6">
            {sections.map((sec) => (
              <div key={sec.key}>
                <h3 className="text-xs font-bold text-[#1a2e05] uppercase tracking-wide mb-3">
                  {sec.label}
                </h3>
                <div className="space-y-3">
                  {sec.qs.map((q, i) => {
                    const given = studentAnswer(q, sub.answers ?? {});
                    const correct = q.correctAnswer || q.answer || '';
                    const answered = given != null && given !== '';
                    const right = isCorrect(q, sub.answers ?? {});
                    const qSecs = questionTimeSeconds(questionTimings, q.id);
                    return (
                      <div
                        key={q.id || `${sec.key}-${i}`}
                        className="rounded-xl border border-[#eef2ea] p-3.5"
                      >
                        <div className="flex items-start gap-3">
                          <span
                            className={`mt-0.5 flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white ${
                              !answered
                                ? 'bg-gray-300'
                                : right
                                  ? 'bg-emerald-500'
                                  : 'bg-rose-500'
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
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700">
                                {qSecs != null ? formatSecondsShort(qSecs) : '—'}
                              </span>
                            </div>
                            {q.passage ? (
                              <div className="mb-2 rounded-xl bg-[#f7faf5] border border-[#eef2ea] px-3 py-2">
                                <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-1">
                                  Passage
                                </p>
                                <MathHtml
                                  as="div"
                                  text={q.passage}
                                  className="text-xs text-gray-600 leading-relaxed"
                                />
                              </div>
                            ) : null}
                            {(q.figureUrl || q.figureAlt) ? (
                              <BankFigure
                                src={q.figureUrl}
                                alt={q.figureAlt || 'Figure'}
                                className="mb-2 max-h-48 rounded-lg border border-[#eef2ea]"
                              />
                            ) : null}
                            <MathHtml
                              as="div"
                              text={q.question}
                              className="text-sm font-semibold text-[#1a2e05] leading-snug"
                            />
                            {Array.isArray(q.options) && q.options.length > 0 && (
                              <ul className="mt-2 space-y-1">
                                {q.options.map((opt, oi) => (
                                  <li key={oi} className="text-xs text-gray-500">
                                    <MathHtml as="span" text={opt} />
                                  </li>
                                ))}
                              </ul>
                            )}
                            <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
                              <div className="rounded-xl bg-[#f7faf5] px-3 py-2">
                                <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400 mb-1">
                                  Student answer
                                </p>
                                <p
                                  className={`font-semibold ${
                                    right
                                      ? 'text-emerald-700'
                                      : answered
                                        ? 'text-rose-700'
                                        : 'text-gray-400'
                                  }`}
                                >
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
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

