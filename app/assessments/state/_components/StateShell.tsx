'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, BookOpen, GraduationCap, Layers } from 'lucide-react';

const STATE_ACCENTS: Record<
  string,
  { from: string; to: string; badge: string; chip: string }
> = {
  NY: {
    from: 'from-[#e8f0ff]',
    to: 'to-[#f5f8ff]',
    badge: 'bg-[#2c5283]/10 text-[#2c5283]',
    chip: 'bg-[#2c5283] text-white',
  },
  NJ: {
    from: 'from-[#eef8e4]',
    to: 'to-[#f7fbf2]',
    badge: 'bg-[#5a8508]/15 text-[#3a5a09]',
    chip: 'bg-[#7FB509] text-white',
  },
  MD: {
    from: 'from-[#e8f6f2]',
    to: 'to-[#f3fbf8]',
    badge: 'bg-[#17554e]/10 text-[#17554e]',
    chip: 'bg-[#17554e] text-white',
  },
  OH: {
    from: 'from-[#fff1e8]',
    to: 'to-[#fff8f3]',
    badge: 'bg-[#b45309]/10 text-[#9a3412]',
    chip: 'bg-[#c2410c] text-white',
  },
  GA: {
    from: 'from-[#f3e8ff]',
    to: 'to-[#faf5ff]',
    badge: 'bg-[#6b21a8]/10 text-[#6b21a8]',
    chip: 'bg-[#7e22ce] text-white',
  },
  TX: {
    from: 'from-[#e8f4ff]',
    to: 'to-[#f0f7ff]',
    badge: 'bg-[#1d4ed8]/10 text-[#1e40af]',
    chip: 'bg-[#1d4ed8] text-white',
  },
};

export default function StateShell({
  title,
  subtitle,
  backHref,
  backLabel = 'Back',
  eyebrow = 'State Assessments',
  accent,
  children,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  backLabel?: string;
  eyebrow?: string;
  /** State code for tinted hero */
  accent?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const tone = accent ? STATE_ACCENTS[accent.toUpperCase()] : null;

  return (
    <div className="min-h-screen bg-[#f7f9f5]">
      <div
        className={`relative overflow-hidden border-b border-[#e4ebe0] ${
          tone
            ? `bg-gradient-to-br ${tone.from} ${tone.to}`
            : 'bg-gradient-to-br from-[#f8fef0] via-white to-[#eef6e4]'
        }`}
      >
        <div className="pointer-events-none absolute -top-16 -right-10 h-56 w-56 rounded-full bg-[#7FB509]/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 left-0 h-40 w-40 rounded-full bg-emerald-200/30 blur-2xl" />

        <div className="relative max-w-5xl mx-auto px-4 sm:px-6 pt-6 pb-10 sm:pb-12">
          <div className="mb-5">
            {backHref ? (
              <Link
                href={backHref}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5a8508] hover:text-[#3a5a09] transition-colors"
              >
                <ArrowLeft className="w-4 h-4" />
                {backLabel}
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => router.push('/')}
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5a8508] hover:text-[#3a5a09] transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                Back to assessments
              </button>
            )}
          </div>

          <div
            className={`inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest px-3 py-1 rounded-full mb-3 ${
              tone?.badge || 'bg-[#7FB509]/15 text-[#5a8508]'
            }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-current" />
            {eyebrow}
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#1a2e05] tracking-tight">
            {title}
          </h1>
          {subtitle ? (
            <p className="mt-2 max-w-2xl text-sm sm:text-base text-[#536476] leading-relaxed">
              {subtitle}
            </p>
          ) : null}
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">{children}</div>
    </div>
  );
}

export function ChoiceTile({
  title,
  body,
  href,
  art,
  accent,
  icon = 'layers',
}: {
  title: string;
  body: string;
  href: string;
  art?: string;
  accent?: string;
  icon?: 'layers' | 'book' | 'grad';
}) {
  const tone = accent ? STATE_ACCENTS[accent.toUpperCase()] : null;
  const Icon =
    icon === 'book' ? BookOpen : icon === 'grad' ? GraduationCap : Layers;

  return (
    <Link
      href={href}
      className="group relative flex flex-col rounded-3xl border border-[#e4ebe0] bg-white shadow-[0_4px_20px_rgba(18,38,55,0.06)] overflow-hidden transition-all duration-300 hover:shadow-[0_12px_32px_rgba(18,38,55,0.1)] hover:-translate-y-1 hover:border-[#c5d9a0]"
    >
      <div
        className={`relative px-5 pt-5 pb-4 ${
          tone
            ? `bg-gradient-to-br ${tone.from} ${tone.to}`
            : 'bg-gradient-to-br from-[#f3f8e8] to-[#eaf6cd]'
        }`}
      >
        <div className="flex items-start justify-between gap-3">
          {art ? (
            <span
              className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl text-sm font-extrabold tracking-wide shadow-sm ${
                tone?.chip || 'bg-[#7FB509] text-white'
              }`}
            >
              {art}
            </span>
          ) : (
            <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white/80 text-[#5a8508] border border-[#dce8d4] shadow-sm">
              <Icon className="w-5 h-5" />
            </span>
          )}
          <span className="opacity-0 group-hover:opacity-100 transition-opacity text-[#5a8508]">
            <ArrowRight className="w-5 h-5" />
          </span>
        </div>
      </div>

      <div className="p-5 flex flex-col flex-1 gap-2">
        <h3 className="text-lg font-bold text-[#1a2e05] leading-snug">{title}</h3>
        <p className="text-sm text-[#617384] leading-relaxed flex-1">{body}</p>
        <span className="mt-3 inline-flex items-center gap-1.5 text-sm font-bold text-[#5a8508]">
          Continue
          <ArrowRight className="w-4 h-4 transition-transform group-hover:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
