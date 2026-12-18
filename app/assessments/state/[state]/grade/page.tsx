'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import Link from 'next/link';
import StateShell, { ChoiceTile } from '../../_components/StateShell';
import {
  banksForGrade,
  gradesForState,
  parseStateCode,
  pathTitle,
  STATE_LABELS,
} from '@/app/data/stateCatalog';

function GradePickerInner() {
  const params = useParams();
  const search = useSearchParams();
  const router = useRouter();
  const state = parseStateCode(typeof params?.state === 'string' ? params.state : undefined);
  const legacyG = search.get('g');

  useEffect(() => {
    if (!state) {
      router.replace('/assessments/state');
      return;
    }
    // Legacy ?g=5 → path /grade/5
    if (legacyG && Number(legacyG) > 0) {
      router.replace(`/assessments/state/${state.toLowerCase()}/grade/${legacyG}`);
    }
  }, [state, router, legacyG]);

  if (!state) return null;
  if (legacyG && Number(legacyG) > 0) return null;

  const grades = gradesForState(state);

  return (
    <StateShell
      title={pathTitle(state, 'grade')}
      subtitle={`${STATE_LABELS[state]} · Pick a grade to see available subjects`}
      backHref={`/assessments/state/${state.toLowerCase()}`}
      backLabel={STATE_LABELS[state]}
      eyebrow={`${STATE_LABELS[state]} · Grades`}
      accent={state}
    >
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4 sm:gap-5">
        {grades.map((g) => {
          const subjects = banksForGrade(state, g)
            .map((b) => b.subject)
            .filter((v, i, a) => a.indexOf(v) === i)
            .join(' · ');
          return (
            <ChoiceTile
              key={g}
              title={`Grade ${g}`}
              body={subjects}
              href={`/assessments/state/${state.toLowerCase()}/grade/${g}`}
              accent={state}
              art={`G${g}`}
            />
          );
        })}
      </div>
      <div className="mt-8 rounded-2xl border border-[#dce8d4] bg-white px-4 py-3 text-sm text-[#536476]">
        Prefer courses?{' '}
        <Link
          href={`/assessments/state/${state.toLowerCase()}/course`}
          className="font-bold text-[#5a8508] hover:underline"
        >
          Browse by course →
        </Link>
      </div>
    </StateShell>
  );
}

export default function StateGradePage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-gray-500">
          Loading grades…
        </div>
      }
    >
      <GradePickerInner />
    </Suspense>
  );
}
