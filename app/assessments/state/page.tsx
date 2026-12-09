'use client';

import StateShell, { ChoiceTile } from './_components/StateShell';
import { STATE_CODES, STATE_LABELS, stateBlurb } from '@/app/data/stateCatalog';

export default function StateAssessmentsPickerPage() {
  return (
    <StateShell
      title="Choose your state"
      subtitle="Practice by grade, course, or graduation exam across New York, New Jersey, and Maryland."
      backHref="/"
      backLabel="Back to assessments"
      eyebrow="State Assessments · 2026–27"
    >
      <div className="mb-6 rounded-2xl border border-[#dce8d4] bg-white/80 px-4 py-3 text-sm text-[#536476]">
        Pick a state to see grade tests, high school courses, and graduation paths available in the catalog.
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        {STATE_CODES.map((code) => (
          <ChoiceTile
            key={code}
            title={STATE_LABELS[code]}
            body={stateBlurb(code)}
            href={`/assessments/state/${code.toLowerCase()}`}
            art={code}
            accent={code}
          />
        ))}
      </div>
    </StateShell>
  );
}
