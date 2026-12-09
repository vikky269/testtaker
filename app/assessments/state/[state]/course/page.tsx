'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import StateShell, { ChoiceTile } from '../../_components/StateShell';
import {
  banksForPath,
  groupCoursesBySubject,
  pathTitle,
  type StateCode,
  STATE_LABELS,
} from '@/app/data/stateCatalog';

function parseState(raw: string | undefined): StateCode | null {
  const u = (raw || '').toUpperCase();
  if (u === 'NY' || u === 'NJ' || u === 'MD') return u;
  return null;
}

export default function StateCoursePage() {
  const params = useParams();
  const router = useRouter();
  const state = parseState(typeof params?.state === 'string' ? params.state : undefined);

  useEffect(() => {
    if (!state) router.replace('/assessments/state');
  }, [state, router]);

  if (!state) return null;

  const banks = banksForPath(state, 'course');
  if (!banks.length) {
    router.replace(`/assessments/state/${state.toLowerCase()}`);
    return null;
  }

  const groups = groupCoursesBySubject(banks);

  return (
    <StateShell
      title={pathTitle(state, 'course')}
      subtitle={`${STATE_LABELS[state]} · Select a course regardless of your current grade`}
      backHref={`/assessments/state/${state.toLowerCase()}`}
      backLabel={STATE_LABELS[state]}
      eyebrow={`${STATE_LABELS[state]} · Courses`}
      accent={state}
    >
      <div className="space-y-10">
        {groups.map((group) => (
          <div key={group.subject}>
            <div className="mb-4 flex items-center gap-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#5a8508]">
                {group.subject}
              </h2>
              <div className="h-px flex-1 bg-[#e4ebe0]" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {group.banks.map((b) => (
                <ChoiceTile
                  key={b.bank}
                  title={b.label}
                  body={`${b.exam} · ${b.bank}`}
                  href={`/assessments/state/setup?bank=${encodeURIComponent(b.bank)}`}
                  accent={state}
                  icon="book"
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </StateShell>
  );
}
