'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import StateShell, { ChoiceTile } from '../../../_components/StateShell';
import {
  banksForGradeDisplay,
  bankToSlug,
  gradesForState,
  parseStateCode,
  STATE_LABELS,
} from '@/app/data/stateCatalog';

export default function StateGradeSubjectsPage() {
  const params = useParams();
  const router = useRouter();
  const state = parseStateCode(typeof params?.state === 'string' ? params.state : undefined);
  const gradeRaw = typeof params?.grade === 'string' ? params.grade : '';
  const grade = Number(gradeRaw);

  useEffect(() => {
    if (!state) {
      router.replace('/assessments/state');
      return;
    }
    if (!Number.isFinite(grade) || !gradesForState(state).includes(grade)) {
      router.replace(`/assessments/state/${state.toLowerCase()}/grade`);
    }
  }, [state, grade, router]);

  if (!state || !Number.isFinite(grade) || !gradesForState(state).includes(grade)) {
    return null;
  }

  const { visible, scienceFork } = banksForGradeDisplay(state, grade);

  return (
    <StateShell
      title={`Grade ${grade}`}
      subtitle={`${STATE_LABELS[state]} · Choose a subject`}
      backHref={`/assessments/state/${state.toLowerCase()}/grade`}
      backLabel="All grades"
      eyebrow={`${STATE_LABELS[state]} · By grade`}
      accent={state}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {visible.map((b) => (
          <ChoiceTile
            key={b.bank}
            title={b.subject}
            body={`${b.exam} · ${b.bank}`}
            href={`/assessments/state/${state.toLowerCase()}/grade/${grade}/${bankToSlug(b.bank)}`}
            accent={state}
            icon="book"
          />
        ))}
        {scienceFork.length > 0 && (
          <ChoiceTile
            title="Science"
            body="Choose Grade 8 Science or high school Physical Science"
            href={`/assessments/state/${state.toLowerCase()}/grade/${grade}/science`}
            accent={state}
            icon="book"
          />
        )}
      </div>
    </StateShell>
  );
}
