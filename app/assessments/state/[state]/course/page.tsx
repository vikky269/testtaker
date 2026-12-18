'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import StateShell, { ChoiceTile } from '../../_components/StateShell';
import {
  banksForPath,
  bankToSlug,
  groupCoursesBySubject,
  groupOhioCourses,
  pathTitle,
  parseStateCode,
  STATE_LABELS,
} from '@/app/data/stateCatalog';

export default function StateCoursePage() {
  const params = useParams();
  const router = useRouter();
  const state = parseStateCode(typeof params?.state === 'string' ? params.state : undefined);

  useEffect(() => {
    if (!state) router.replace('/assessments/state');
  }, [state, router]);

  if (!state) return null;

  const banks = banksForPath(state, 'course');
  if (!banks.length) {
    router.replace(`/assessments/state/${state.toLowerCase()}`);
    return null;
  }

  const hrefFor = (bankId: string) =>
    `/assessments/state/${state.toLowerCase()}/course/${bankToSlug(bankId)}`;

  if (state === 'OH') {
    const { traditional, integrated, shared } = groupOhioCourses(banks);
    return (
      <StateShell
        title={pathTitle(state, 'course')}
        subtitle={`${STATE_LABELS[state]} · Use your school’s math pathway. Other subjects are shared.`}
        backHref={`/assessments/state/${state.toLowerCase()}`}
        backLabel={STATE_LABELS[state]}
        eyebrow={`${STATE_LABELS[state]} · Courses`}
        accent={state}
      >
        <div className="space-y-10">
          <div>
            <div className="mb-4 flex items-center gap-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#5a8508]">
                Traditional math pathway
              </h2>
              <div className="h-px flex-1 bg-[#e4ebe0]" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {traditional.map((b) => (
                <ChoiceTile
                  key={b.bank}
                  title={b.label}
                  body={`${b.exam} · Traditional pathway`}
                  href={hrefFor(b.bank)}
                  accent={state}
                  icon="book"
                />
              ))}
            </div>
          </div>
          <div>
            <div className="mb-4 flex items-center gap-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#5a8508]">
                Integrated math pathway
              </h2>
              <div className="h-px flex-1 bg-[#e4ebe0]" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {integrated.map((b) => (
                <ChoiceTile
                  key={b.bank}
                  title={b.label}
                  body={`${b.exam} · Integrated pathway`}
                  href={hrefFor(b.bank)}
                  accent={state}
                  icon="book"
                />
              ))}
            </div>
          </div>
          <div>
            <div className="mb-4 flex items-center gap-3">
              <h2 className="text-xs font-extrabold uppercase tracking-widest text-[#5a8508]">
                All pathways
              </h2>
              <div className="h-px flex-1 bg-[#e4ebe0]" />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
              {shared.map((b) => (
                <ChoiceTile
                  key={b.bank}
                  title={b.label}
                  body={`${b.exam} · ${b.subject}`}
                  href={hrefFor(b.bank)}
                  accent={state}
                  icon="book"
                />
              ))}
            </div>
          </div>
        </div>
      </StateShell>
    );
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
                  href={hrefFor(b.bank)}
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
