'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import Link from 'next/link';
import StateShell from '../../../../_components/StateShell';
import BankSetupPanel from '../../../../_components/BankSetupPanel';
import {
  lookupBankBySlug,
  parseStateCode,
} from '@/app/data/stateCatalog';

export default function GradeBankSetupPage() {
  const params = useParams();
  const router = useRouter();
  const state = parseStateCode(typeof params?.state === 'string' ? params.state : undefined);
  const grade = Number(typeof params?.grade === 'string' ? params.grade : '');
  const slug = typeof params?.bank === 'string' ? params.bank : '';
  const bank = lookupBankBySlug(slug);

  useEffect(() => {
    if (!state) {
      router.replace('/assessments/state');
      return;
    }
    if (
      !bank ||
      bank.state !== state ||
      bank.selection_type !== 'grade' ||
      bank.grade !== grade
    ) {
      router.replace(`/assessments/state/${state.toLowerCase()}/grade`);
    }
  }, [state, bank, grade, router]);

  if (!state) return null;
  if (
    !bank ||
    bank.state !== state ||
    bank.selection_type !== 'grade' ||
    bank.grade !== grade
  ) {
    return (
      <StateShell title="Test not found" subtitle="That grade bank is not in the catalog.">
        <Link
          href={`/assessments/state/${state.toLowerCase()}/grade`}
          className="inline-flex px-5 py-3 rounded-xl bg-[#7FB509] text-white text-sm font-bold"
        >
          Back to grades
        </Link>
      </StateShell>
    );
  }

  return <BankSetupPanel bank={bank} />;
}
