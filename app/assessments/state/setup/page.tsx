'use client';

import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import StateShell from '../_components/StateShell';
import BankSetupPanel from '../_components/BankSetupPanel';
import { lookupBank } from '@/app/data/stateCatalog';

function SetupInner() {
  const search = useSearchParams();
  const bankId = search.get('bank') || '';
  const bank = lookupBank(bankId);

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

  return <BankSetupPanel bank={bank} />;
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
