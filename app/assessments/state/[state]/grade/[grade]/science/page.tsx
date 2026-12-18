'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import StateShell, { ChoiceTile } from '../../../../_components/StateShell';
import {
  banksForGradeDisplay,
  bankToSlug,
  parseStateCode,
  STATE_LABELS,
} from '@/app/data/stateCatalog';

/** Georgia Grade 8: enrollment choice between G8 Science and HS Physical Science. */
export default function GaGrade8SciencePage() {
  const params = useParams();
  const router = useRouter();
  const state = parseStateCode(typeof params?.state === 'string' ? params.state : undefined);
  const grade = Number(typeof params?.grade === 'string' ? params.grade : '');

  useEffect(() => {
    if (!state) {
      router.replace('/assessments/state');
      return;
    }
    if (state !== 'GA' || grade !== 8) {
      router.replace(`/assessments/state/${state.toLowerCase()}/grade/${grade || ''}`);
    }
  }, [state, grade, router]);

  if (!state || state !== 'GA' || grade !== 8) return null;

  const { scienceFork } = banksForGradeDisplay(state, grade);
  if (!scienceFork.length) {
    router.replace(`/assessments/state/ga/grade/8`);
    return null;
  }

  return (
    <StateShell
      title="Which science course?"
      subtitle="Choose only the course you are enrolled in. These are separate banks."
      backHref="/assessments/state/ga/grade/8"
      backLabel="Grade 8"
      eyebrow={`${STATE_LABELS.GA} · Grade 8 Science`}
      accent="GA"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {scienceFork.map((b) => (
          <ChoiceTile
            key={b.bank}
            title={b.label}
            body={`${b.exam} · ${b.bank}`}
            href={`/assessments/state/ga/grade/8/${bankToSlug(b.bank)}`}
            accent="GA"
            icon="book"
          />
        ))}
      </div>
    </StateShell>
  );
}
