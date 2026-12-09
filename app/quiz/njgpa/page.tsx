'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Legacy NJGPA card → New Jersey graduation components. */
export default function LegacyNjgpaRedirect() {
  const router = useRouter();

  useEffect(() => {
    router.replace('/assessments/state/nj/graduation');
  }, [router]);

  return (
    <div className="min-h-screen flex flex-col items-center justify-center p-6 text-center">
      <p className="text-sm font-semibold text-gray-800 mb-1">NJGPA lives under New Jersey</p>
      <p className="text-sm text-gray-500">Redirecting to graduation proficiency…</p>
    </div>
  );
}
