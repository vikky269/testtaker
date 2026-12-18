'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import StateShell, { ChoiceTile } from '../_components/StateShell';
import {
  parseStateCode,
  pathTitle,
  pathsForState,
  STATE_LABELS,
} from '@/app/data/stateCatalog';

export default function StatePathPage() {
  const params = useParams();
  const router = useRouter();
  const state = parseStateCode(typeof params?.state === 'string' ? params.state : undefined);

  useEffect(() => {
    if (!state) router.replace('/assessments/state');
  }, [state, router]);

  if (!state) return null;

  const paths = pathsForState(state);

  return (
    <StateShell
      title={STATE_LABELS[state]}
      subtitle="Choose the kind of test you are preparing for."
      backHref="/assessments/state"
      backLabel="Choose state"
      eyebrow={`${STATE_LABELS[state]} · paths`}
      accent={state}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
        {paths.map((p) => (
          <ChoiceTile
            key={p}
            title={pathTitle(state, p)}
            body={
              p === 'graduation'
                ? 'Grade 11 / retake · English or math'
                : p === 'grade'
                  ? 'Pick a grade to see available subjects.'
                  : 'Select a course regardless of your current grade.'
            }
            href={`/assessments/state/${state.toLowerCase()}/${p}`}
            accent={state}
            icon={p === 'graduation' ? 'grad' : p === 'course' ? 'book' : 'layers'}
          />
        ))}
      </div>
    </StateShell>
  );
}
