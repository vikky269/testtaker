'use client';

import { formatSecondsShort, type UkSectionAvgs, type QuestionTimings } from '@/app/utils/ukTiming';

type SectionDurations = {
  math?: number | null;
  ela?: number | null;
  science?: number | null;
  total?: number | null;
};

export default function UkTimingInsights({
  sectionDurations,
  avgSecondsPerQuestion,
  questionTimings,
  compact = false,
}: {
  sectionDurations?: SectionDurations | null;
  avgSecondsPerQuestion?: UkSectionAvgs | null;
  questionTimings?: QuestionTimings | null;
  compact?: boolean;
}) {
  const hasSections =
    sectionDurations &&
    (sectionDurations.math != null ||
      sectionDurations.ela != null ||
      sectionDurations.science != null ||
      sectionDurations.total != null);

  const hasAvgs =
    avgSecondsPerQuestion &&
    (avgSecondsPerQuestion.overall != null ||
      avgSecondsPerQuestion.math != null ||
      avgSecondsPerQuestion.ela != null ||
      avgSecondsPerQuestion.science != null);

  if (!hasSections && !hasAvgs) return null;

  const timedQuestions = questionTimings
    ? Object.values(questionTimings).filter((s) => s > 0).length
    : 0;

  return (
    <div
      className={`rounded-2xl border border-[#dce8d4] bg-gradient-to-br from-[#f7fbf2] to-white shadow-sm ${
        compact ? 'p-4' : 'p-5'
      }`}
    >
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-[#5f8a08]">
            UK timing insights
          </p>
          <h3 className="text-sm font-bold text-[#1a2e05]">Time spent by section</h3>
        </div>
        {timedQuestions > 0 && (
          <p className="text-[11px] font-medium text-gray-400">
            Tracked on {timedQuestions} question{timedQuestions === 1 ? '' : 's'}
          </p>
        )}
      </div>

      {hasSections && (
        <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: 'Math', value: sectionDurations?.math, tone: 'bg-indigo-50 text-indigo-700' },
            { label: 'ELA', value: sectionDurations?.ela, tone: 'bg-emerald-50 text-emerald-700' },
            { label: 'Science', value: sectionDurations?.science, tone: 'bg-amber-50 text-amber-700' },
            { label: 'Total', value: sectionDurations?.total, tone: 'bg-[#eef5e3] text-[#3a5a09]' },
          ].map((item) => (
            <div key={item.label} className={`rounded-xl px-3 py-2.5 ${item.tone}`}>
              <p className="text-[10px] font-bold uppercase tracking-wide opacity-70">{item.label}</p>
              <p className="text-base font-extrabold mt-0.5">{formatSecondsShort(item.value)}</p>
            </div>
          ))}
        </div>
      )}

      {hasAvgs && (
        <div>
          <p className="text-[10px] font-extrabold uppercase tracking-widest text-gray-400 mb-2">
            Average time per question
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              { label: 'Math', value: avgSecondsPerQuestion?.math },
              { label: 'ELA', value: avgSecondsPerQuestion?.ela },
              { label: 'Science', value: avgSecondsPerQuestion?.science },
              { label: 'Overall', value: avgSecondsPerQuestion?.overall },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-xl border border-[#e8efe3] bg-white px-3 py-2.5"
              >
                <p className="text-[10px] font-bold uppercase tracking-wide text-gray-400">
                  {item.label}
                </p>
                <p className="text-base font-extrabold text-[#1a2e05] mt-0.5">
                  {formatSecondsShort(item.value)}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
