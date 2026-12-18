'use client';

import StateShell, { ChoiceTile } from './_components/StateShell';
import { catalogCounts, STATE_CODES, STATE_LABELS, stateBlurb } from '@/app/data/stateCatalog';

export default function StateAssessmentsPickerPage() {
  const counts = catalogCounts();

  return (
    <StateShell
      title="Choose your state"
      subtitle="Choose your state, grade or course, then practise by subject. Grades 3–8 and high school — coverage varies by test."
      backHref="/"
      backLabel="Back to assessments"
      eyebrow="State Assessments · 2026–27"
    >
      <div className="mb-6 rounded-2xl border border-[#dce8d4] bg-white/80 px-4 py-3 text-sm text-[#536476]">
        {counts.total} catalog banks across six states. Question inventory is still being prepared —
        routes and setup are available now.
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {STATE_CODES.map((code) => (
          <ChoiceTile
            key={code}
            title={STATE_LABELS[code]}
            body={`${stateBlurb(code)} · ${counts.byState[code]} banks`}
            href={`/assessments/state/${code.toLowerCase()}`}
            art={code}
            accent={code}
          />
        ))}
      </div>
    </StateShell>
  );
}
