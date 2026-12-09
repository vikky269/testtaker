'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import NavHeader from './components/NavHeader/NavHeader';
import QuizCardGrid from './components/Quizcard/QuizCard';
import {
  ASSESSMENT_CATEGORIES,
  quizData,
  type AssessmentCategoryId,
} from './data/mockdata';
import {
  isNjgpaQuery,
  searchStateBanks,
  STATE_LABELS,
} from './data/stateCatalog';

const newUI = () => {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<AssessmentCategoryId>('all');

  const tests = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = quizData.filter((test) =>
      category === 'all' ? true : test.filterCategory === category
    );

    if (!q) return list;

    // NJGPA search → surface State Assessments card and hint graduation path
    if (isNjgpaQuery(q)) {
      const stateCard = quizData.find((t) => t.id === 'state-assessments');
      return stateCard ? [stateCard] : [];
    }

    const stateHits = searchStateBanks(q);
    const cardMatches = list.filter((test) =>
      [test.title, test.category, test.level, test.id, test.description]
        .join(' ')
        .toLowerCase()
        .includes(q)
    );

    if (stateHits.length && category === 'all') {
      const stateCard = quizData.find((t) => t.id === 'state-assessments');
      if (stateCard && !cardMatches.some((c) => c.id === 'state-assessments')) {
        return [stateCard, ...cardMatches];
      }
    }

    return cardMatches;
  }, [query, category]);

  const njgpaHint = isNjgpaQuery(query.trim());
  const stateSearchHits =
    query.trim() && category === 'all' ? searchStateBanks(query.trim()).slice(0, 6) : [];

  return (
    <div className="min-h-screen">
      <NavHeader onSearch={setQuery} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-16 pt-4">
        <div className="flex flex-col gap-2">
          {[ASSESSMENT_CATEGORIES.slice(0, 4), ASSESSMENT_CATEGORIES.slice(4)].map(
            (row, rowIdx) => (
              <div key={rowIdx} className="flex flex-wrap gap-2">
                {row.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    aria-pressed={category === c.id}
                    onClick={() => setCategory(c.id)}
                    className={`px-3.5 py-2 text-xs sm:text-sm font-bold rounded-xl border cursor-pointer transition-colors ${
                      category === c.id
                        ? 'border-[#7FB509] bg-[#f0fce8] text-[#5a8508]'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )
          )}
        </div>

        {njgpaHint && (
          <div className="mt-3 rounded-2xl border border-[#dce8d4] bg-[#f7fbf2] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-700">
              <span className="font-bold text-[#1a2e05]">NJGPA</span> lives under New Jersey
              graduation proficiency — not a standalone card.
            </p>
            <button
              type="button"
              onClick={() => router.push('/assessments/state/nj/graduation')}
              className="px-4 py-2 text-xs font-bold rounded-xl bg-[#7FB509] hover:bg-[#6a9a07] text-white cursor-pointer"
            >
              Open NJGPA →
            </button>
          </div>
        )}

        {stateSearchHits.length > 0 && !njgpaHint && (
          <div className="mt-3 rounded-2xl border border-gray-100 bg-white px-4 py-3">
            <p className="text-[11px] font-bold uppercase tracking-widest text-gray-400 mb-2">
              State catalog matches
            </p>
            <div className="flex flex-wrap gap-2">
              {stateSearchHits.map((b) => (
                <button
                  key={b.bank}
                  type="button"
                  onClick={() =>
                    router.push(`/assessments/state/setup?bank=${encodeURIComponent(b.bank)}`)
                  }
                  className="text-xs font-semibold px-3 py-1.5 rounded-full border border-gray-200 hover:border-[#7FB509] hover:bg-[#f0fce8] text-gray-700 cursor-pointer"
                >
                  {STATE_LABELS[b.state]} · {b.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {category === 'ap' && tests.every((t) => t.comingSoon) && (
          <p className="mt-3 text-sm text-gray-500">
            Advanced Placement banks are not published yet.
          </p>
        )}
      </div>

      <QuizCardGrid tests={tests} query={query} />
    </div>
  );
};

export default newUI;
