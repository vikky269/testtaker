'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import StateShell, { ChoiceTile } from '../../_components/StateShell';
import {
  banksForPath,
  pathTitle,
  type StateCode,
  STATE_LABELS,
} from '@/app/data/stateCatalog';

function parseState(raw: string | undefined): StateCode | null {
  const u = (raw || '').toUpperCase();
  if (u === 'NY' || u === 'NJ' || u === 'MD') return u;
  return null;
}

export default function StateGraduationPage() {
  const params = useParams();
  const router = useRouter();
  const state = parseState(typeof params?.state === 'string' ? params.state : undefined);

  useEffect(() => {
    if (!state) router.replace('/assessments/state');
  }, [state, router]);

  if (!state) return null;

  const banks = banksForPath(state, 'graduation');
  if (!banks.length) {
    router.replace(`/assessments/state/${state.toLowerCase()}`);
    return null;
  }

  return (
    <StateShell
      title={pathTitle(state, 'graduation')}
      subtitle={`${STATE_LABELS[state]} · Grade 11 / retake · Choose your component`}
      backHref={`/assessments/state/${state.toLowerCase()}`}
      backLabel={STATE_LABELS[state]}
      eyebrow={`${STATE_LABELS[state]} · Graduation`}
      accent={state}
    >
      <div className="mb-6 rounded-2xl border border-[#dce8d4] bg-white px-4 py-3 text-sm text-[#536476]">
        NJGPA is primarily taken in Grade 11 (or as a retake). Pick ELA or Mathematics to continue.
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {banks.map((b) => (
          <ChoiceTile
            key={b.bank}
            title={b.subject}
            body={`${b.exam} · ${b.bank}`}
            href={`/assessments/state/setup?bank=${encodeURIComponent(b.bank)}`}
            accent={state}
            icon="grad"
          />
        ))}
      </div>
    </StateShell>
  );
}
