'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import Link from 'next/link';
import StateShell from '../../../_components/StateShell';
import BankSetupPanel from '../../../_components/BankSetupPanel';
import { lookupBankBySlug, parseStateCode } from '@/app/data/stateCatalog';

export default function GraduationBankSetupPage() {
  const params = useParams();
  const router = useRouter();
  const state = parseStateCode(typeof params?.state === 'string' ? params.state : undefined);
  const slug = typeof params?.bank === 'string' ? params.bank : '';
  const bank = lookupBankBySlug(slug);

  useEffect(() => {
    if (!state) {
      router.replace('/assessments/state');
      return;
    }
    if (!bank || bank.state !== state || bank.selection_type !== 'graduation') {
      router.replace(`/assessments/state/${state.toLowerCase()}/graduation`);
    }
  }, [state, bank, router]);

  if (!state) return null;
  if (!bank || bank.state !== state || bank.selection_type !== 'graduation') {
    return (
      <StateShell title="Test not found" subtitle="That graduation bank is not in the catalog.">
        <Link
          href={`/assessments/state/${state.toLowerCase()}/graduation`}
          className="inline-flex px-5 py-3 rounded-xl bg-[#7FB509] text-white text-sm font-bold"
        >
          Back to graduation
        </Link>
      </StateShell>
    );
  }

  return <BankSetupPanel bank={bank} />;
}
