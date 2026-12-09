'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import StateShell from '../_components/StateShell';
import {
  bankHasInventory,
  lookupBank,
  STATE_LABELS,
  type StateCode,
} from '@/app/data/stateCatalog';

type Mode = 'Practice' | 'Diagnostic' | 'Mock';

function parentHref(state: StateCode, selection: string, grade: number | null): string {
  const base = `/assessments/state/${state.toLowerCase()}`;
  if (selection === 'grade' && grade != null) {
    return `${base}/grade?g=${grade}`;
  }
  if (selection === 'course') return `${base}/course`;
  if (selection === 'graduation') return `${base}/graduation`;
  return base;
}

function SetupInner() {
  const search = useSearchParams();
  const router = useRouter();
  const bankId = search.get('bank') || '';
  const bank = lookupBank(bankId);

  const [mode, setMode] = useState<Mode>('Practice');
  const [count, setCount] = useState(20);
  const [difficulty, setDifficulty] = useState<'Mixed' | 'Easy' | 'Intermediate' | 'Hard'>(
    'Mixed'
  );
  const [timed, setTimed] = useState(false);
  const [showUnavailable, setShowUnavailable] = useState(false);

  if (!bank) {
    return (
      <StateShell title="Test not found" subtitle="That bank ID is not in the catalog.">
        <Link
          href="/assessments/state"
          className="inline-flex px-5 py-3 rounded-xl bg-[#7FB509] text-white text-sm font-bold"
        >
          Choose a state test
        </Link>
      </StateShell>
    );
  }

  const back = parentHref(bank.state, bank.selection_type, bank.grade);
  const available = bankHasInventory(bank);

  const handleStart = () => {
    // Banks are not imported yet — never launch an empty quiz.
    if (mode === 'Mock' || !available) {
      setShowUnavailable(true);
      return;
    }
    setShowUnavailable(true);
  };

  return (
    <StateShell
      title={bank.label}
      subtitle={`${STATE_LABELS[bank.state]} · ${bank.exam}`}
      backHref={back}
      backLabel="Change test"
      eyebrow={`${STATE_LABELS[bank.state]} · Setup`}
      accent={bank.state}
    >
      <div className="max-w-xl">
        <div className="mb-4 flex flex-wrap gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full bg-[#e8f5c0] text-[#3a5a09]">
            {bank.bank}
          </span>
          <span className="text-[11px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full bg-white border border-[#e4ebe0] text-[#617384]">
            {bank.cycle}
          </span>
          {bank.grade != null && (
            <span className="text-[11px] font-bold uppercase tracking-wide px-2.5 py-1 rounded-full bg-white border border-[#e4ebe0] text-[#617384]">
              Grade {bank.grade}
            </span>
          )}
        </div>

        <div className="rounded-3xl border border-[#e4ebe0] bg-white shadow-[0_8px_28px_rgba(18,38,55,0.07)] overflow-hidden">
          <div className="bg-gradient-to-r from-[#1a2e05] to-[#3a5a09] px-6 py-4 text-white">
            <p className="text-[11px] font-bold uppercase tracking-widest text-[#a3d926]">
              Configure session
            </p>
            <h2 className="text-lg font-bold mt-0.5">Set up your test</h2>
          </div>

          <div className="p-6 space-y-5">
            <label className="block text-sm font-semibold text-[#1a2e05]">
              Mode
              <select
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value as Mode);
                  setShowUnavailable(false);
                }}
                className="mt-1.5 w-full rounded-xl border border-[#dce3de] bg-[#fafbf9] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#7FB509]/25 focus:border-[#7FB509]"
              >
                <option>Practice</option>
                <option>Diagnostic</option>
                <option>Mock</option>
              </select>
            </label>

            {mode === 'Mock' ? (
              <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                Mock is unavailable until a verified form and sufficient questions are published for{' '}
                <span className="font-semibold">{bank.bank}</span>.
              </div>
            ) : mode === 'Practice' ? (
              <>
                <label className="block text-sm font-semibold text-[#1a2e05]">
                  Questions
                  <select
                    value={count}
                    onChange={(e) => setCount(Number(e.target.value))}
                    className="mt-1.5 w-full rounded-xl border border-[#dce3de] bg-[#fafbf9] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#7FB509]/25 focus:border-[#7FB509]"
                  >
                    {[10, 20, 30, 50].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block text-sm font-semibold text-[#1a2e05]">
                  Difficulty
                  <select
                    value={difficulty}
                    onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}
                    className="mt-1.5 w-full rounded-xl border border-[#dce3de] bg-[#fafbf9] px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#7FB509]/25 focus:border-[#7FB509]"
                  >
                    <option>Mixed</option>
                    <option>Easy</option>
                    <option>Intermediate</option>
                    <option>Hard</option>
                  </select>
                </label>
                <label className="flex items-center gap-2.5 text-sm text-[#3a4a3a] cursor-pointer rounded-xl border border-[#e4ebe0] bg-[#f7faf5] px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={timed}
                    onChange={(e) => setTimed(e.target.checked)}
                    className="accent-[#7FB509] w-4 h-4"
                  />
                  Use a 20-minute practice timer
                </label>
              </>
            ) : (
              <div className="rounded-xl border border-[#e4ebe0] bg-[#f7faf5] px-4 py-3 text-sm text-[#536476]">
                20 questions · Mixed topics · Untimed
              </div>
            )}

            {mode !== 'Mock' && (
              <button
                type="button"
                onClick={handleStart}
                className="w-full py-3.5 text-sm font-bold rounded-2xl bg-[#7FB509] hover:bg-[#6a9a07] text-white shadow-sm hover:shadow-md transition-all cursor-pointer"
              >
                Start Quiz
              </button>
            )}

            {showUnavailable && (
              <div className="rounded-2xl border border-[#c5d9a0] bg-gradient-to-br from-[#f7fbf2] to-white px-4 py-4">
                <p className="text-base font-bold text-[#1a2e05]">Questions are being prepared</p>
                <p className="text-sm text-[#536476] mt-1 leading-relaxed">
                  This bank ({bank.bank}) is in the {bank.cycle} catalog but does not have published
                  inventory yet. Choose another test, or check back once the question banks are
                  imported.
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => router.push(back)}
                    className="px-4 py-2.5 text-sm font-bold rounded-xl bg-[#7FB509] hover:bg-[#6a9a07] text-white cursor-pointer"
                  >
                    Choose another test
                  </button>
                  <Link
                    href="/assessments/state"
                    className="px-4 py-2.5 text-sm font-bold rounded-xl border border-[#dce8d4] text-[#3a5a09] hover:bg-[#f0fce8]"
                  >
                    All states
                  </Link>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </StateShell>
  );
}

export default function StateSetupPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-gray-500">
          Loading setup…
        </div>
      }
    >
      <SetupInner />
    </Suspense>
  );
}
