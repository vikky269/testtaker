'use client';

import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import Link from 'next/link';
import StateShell, { ChoiceTile } from '../../_components/StateShell';
import {
  banksForGrade,
  gradesForState,
  type StateCode,
  STATE_LABELS,
} from '@/app/data/stateCatalog';

function parseState(raw: string | undefined): StateCode | null {
  const u = (raw || '').toUpperCase();
  if (u === 'NY' || u === 'NJ' || u === 'MD') return u;
  return null;
}

function GradePickerInner() {
  const params = useParams();
  const search = useSearchParams();
  const router = useRouter();
  const state = parseState(typeof params?.state === 'string' ? params.state : undefined);
  const gradeParam = search.get('g');
  const gradeNum = gradeParam ? Number(gradeParam) : null;

  useEffect(() => {
    if (!state) router.replace('/assessments/state');
  }, [state, router]);

  if (!state) return null;

  const grades = gradesForState(state);

  if (gradeNum && grades.includes(gradeNum)) {
    const banks = banksForGrade(state, gradeNum);
    return (
      <StateShell
        title={`Grade ${gradeNum}`}
        subtitle={`${STATE_LABELS[state]} · Choose a subject`}
        backHref={`/assessments/state/${state.toLowerCase()}/grade`}
        backLabel="All grades"
        eyebrow={`${STATE_LABELS[state]} · By grade`}
        accent={state}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          {banks.map((b) => (
            <ChoiceTile
              key={b.bank}
              title={b.subject}
              body={`${b.exam} · ${b.bank}`}
              href={`/assessments/state/setup?bank=${encodeURIComponent(b.bank)}`}
              accent={state}
              icon="book"
            />
          ))}
        </div>
      </StateShell>
    );
  }

  return (
    <StateShell
      title="By grade"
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
            .join(' · ');
          return (
            <ChoiceTile
              key={g}
              title={`Grade ${g}`}
              body={subjects}
              href={`/assessments/state/${state.toLowerCase()}/grade?g=${g}`}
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
          Loading…
        </div>
      }
    >
      <GradePickerInner />
    </Suspense>
  );
}
