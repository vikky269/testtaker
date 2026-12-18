'use client';

import { Suspense, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

/** Legacy STATE TEST entry → new State Assessments flow. */
function RedirectInner() {
  const router = useRouter();
  const search = useSearchParams();

  useEffect(() => {
    const state = (search.get('state') || '').toLowerCase();
    const map: Record<string, string> = {
      'new-york': 'ny',
      ny: 'ny',
      'new-jersey': 'nj',
      nj: 'nj',
      maryland: 'md',
      md: 'md',
      ohio: 'oh',
      oh: 'oh',
      georgia: 'ga',
      ga: 'ga',
      texas: 'tx',
      tx: 'tx',
    };
    const code = map[state];
    if (code) {
      router.replace(`/assessments/state/${code}`);
      return;
    }
    router.replace('/assessments/state');
  }, [router, search]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
      <p className="text-sm font-semibold text-gray-800 mb-1">State Assessments have moved</p>
      <p className="text-sm text-gray-500">Redirecting you to the new picker…</p>
    </div>
  );
}

export default function LegacyStateTestRedirect() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-sm text-gray-500">
          Redirecting…
        </div>
      }
    >
      <RedirectInner />
    </Suspense>
  );
}
