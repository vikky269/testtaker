'use client';

import type { CSSProperties, ReactNode } from 'react';
import { Outfit } from 'next/font/google';
import {
  AlertCircle, BookOpen, Calculator, Check, Clock, FlaskConical, TrendingUp,
} from 'lucide-react';

const outfit = Outfit({ subsets: ['latin'], weight: ['400', '500', '600', '700', '800'] });

const EXAMS = ['SAT', 'PSAT', 'SSAT', 'SHSAT', 'GED', 'State tests', 'K–12'];

const PREVIEW_OPTIONS = ['x = 4', 'x = 6', 'x = 8', 'x = 12'];

const PREVIEW_SUBJECTS = [
  { label: 'Math', value: 90, color: '#818cf8', Icon: Calculator },
  { label: 'ELA', value: 80, color: '#2dd4bf', Icon: BookOpen },
  { label: 'Science', value: 70, color: '#fbbf24', Icon: FlaskConical },
];

export const authInputClass =
  'w-full rounded-xl border border-neutral-200 bg-neutral-50/60 py-3 pl-11 pr-4 text-sm text-neutral-900 ' +
  'placeholder:text-neutral-400 transition-all duration-150 hover:border-neutral-300 ' +
  'focus:border-[#7FB509] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#7FB509]/15';

export const authLabelClass = 'mb-1.5 block text-sm font-semibold text-neutral-700';

export const authIconClass = 'pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400';

export const authToggleClass =
  'absolute right-3 top-1/2 -translate-y-1/2 cursor-pointer rounded-md p-1 text-neutral-400 transition-colors hover:text-[#5a8508]';

export const authButtonClass =
  'flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#7FB509] py-3 text-sm font-bold text-white ' +
  'shadow-sm transition-all duration-150 hover:bg-[#6b970a] hover:shadow-md active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60';

export const authLinkClass = 'font-semibold text-[#5a8508] hover:underline';

export const authFooterLinkClass = 'inline-flex items-center gap-1.5 transition-colors hover:text-[#5a8508]';

export function AuthError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-rose-100 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      {message}
    </div>
  );
}

const GRID = 48;

const BEAMS_X = [
  { row: 2, dur: 9, delay: 0 },
  { row: 6, dur: 12, delay: -5 },
  { row: 10, dur: 10, delay: -3 },
  { row: 13, dur: 13, delay: -8 },
];

const BEAMS_Y = [
  { col: 1, dur: 11, delay: -2 },
  { col: 7, dur: 14, delay: -7 },
  { col: 12, dur: 10, delay: -4 },
];

const CELLS = [
  { col: 0, row: 3, dur: 6, delay: 0 },
  { col: 11, row: 1, dur: 8, delay: -3 },
  { col: 13, row: 5, dur: 7, delay: -1 },
  { col: 1, row: 9, dur: 9, delay: -5 },
  { col: 12, row: 11, dur: 6.5, delay: -2 },
  { col: 3, row: 12, dur: 8, delay: -6 },
];

const SYMBOLS = [
  { sym: '+', x: 6, y: 8, size: 22, dur: 8, delay: 0 },
  { sym: 'π', x: 84, y: 10, size: 24, dur: 10, delay: -3 },
  { sym: '∑', x: 90, y: 32, size: 22, dur: 9, delay: -6 },
  { sym: '√', x: 4, y: 42, size: 22, dur: 11, delay: -2 },
  { sym: '÷', x: 92, y: 58, size: 20, dur: 8.5, delay: -4 },
  { sym: '∞', x: 5, y: 70, size: 22, dur: 10, delay: -7 },
  { sym: 'Δ', x: 86, y: 84, size: 20, dur: 9.5, delay: -1 },
  { sym: '=', x: 48, y: 4, size: 18, dur: 12, delay: -5 },
];

const motion = (dur: number, delay: number, extra: CSSProperties = {}) =>
  ({ ...extra, '--auth-dur': `${dur}s`, '--auth-delay': `${delay}s` }) as CSSProperties;

function GridMotion() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 select-none overflow-hidden [container-type:size]">
      <div className="auth-drift absolute -left-24 top-1/4 h-80 w-80 rounded-full bg-[#7FB509]/15 blur-3xl" />
      <div
        className="auth-drift absolute -right-20 bottom-0 h-72 w-72 rounded-full bg-teal-300/10 blur-3xl"
        style={{ animationDelay: '-9s' }}
      />

      {CELLS.map(({ col, row, dur, delay }) => (
        <span
          key={`c${col}-${row}`}
          className="auth-cell absolute bg-[#b6e35a]/[0.08]"
          style={motion(dur, delay, { left: col * GRID + 1, top: row * GRID + 1, width: GRID - 1, height: GRID - 1 })}
        />
      ))}

      {BEAMS_X.map(({ row, dur, delay }) => (
        <span
          key={`x${row}`}
          className="auth-beam-x absolute left-0 h-px w-32 bg-gradient-to-r from-transparent to-[#b6e35a]/70"
          style={motion(dur, delay, { top: row * GRID })}
        />
      ))}

      {BEAMS_Y.map(({ col, dur, delay }) => (
        <span
          key={`y${col}`}
          className="auth-beam-y absolute top-0 h-32 w-px bg-gradient-to-b from-transparent to-[#b6e35a]/60"
          style={motion(dur, delay, { left: col * GRID })}
        />
      ))}

      {SYMBOLS.map(({ sym, x, y, size, dur, delay }, i) => (
        <span
          key={sym}
          className="auth-float absolute font-semibold text-white/[0.14]"
          style={{
            ...motion(dur, delay, { left: `${x}%`, top: `${y}%`, fontSize: size }),
            '--auth-dx': `${i % 2 ? -10 : 10}px`,
            '--auth-rot': `${i % 2 ? -12 : 12}deg`,
          } as CSSProperties}
        >
          {sym}
        </span>
      ))}
    </div>
  );
}

interface AuthLayoutProps {
  headline: string;
  highlight: string;
  description: string;
  children: ReactNode;
}

function PreviewPanel({ headline, highlight, description }: Omit<AuthLayoutProps, 'children'>) {
  return (
    <div className="relative hidden w-[52%] overflow-hidden bg-[#14280a] lg:flex lg:items-center lg:justify-center">
      <div
        aria-hidden
        className="absolute inset-0"
        style={{
          background:
            'radial-gradient(60% 50% at 15% 10%, rgba(127,181,9,0.35), transparent 70%), radial-gradient(50% 45% at 90% 90%, rgba(45,212,191,0.14), transparent 70%), linear-gradient(160deg, #1d3a0b 0%, #11230a 60%, #0c1a07 100%)',
        }}
      />
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)',
          backgroundSize: '48px 48px',
          maskImage: 'radial-gradient(ellipse at center, black 45%, transparent 90%)',
          WebkitMaskImage: 'radial-gradient(ellipse at center, black 45%, transparent 90%)',
        }}
      />
      <GridMotion />

      <div className="relative z-10 w-full max-w-xl px-10 py-8 xl:px-12 [@media(max-height:780px)]:py-5">
        <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1 text-xs font-medium text-white/80">
          <span className="h-1.5 w-1.5 rounded-full bg-[#b6e35a]" />
          SmartMathz Test Taker
        </span>
        <h2 className="mt-4 text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl [@media(max-height:780px)]:mt-3 [@media(max-height:780px)]:text-[28px]">
          {headline}
          <br />
          <span className="text-[#b6e35a]">{highlight}</span>
        </h2>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-white/65 xl:text-base [@media(max-height:780px)]:mt-2 [@media(max-height:780px)]:text-sm [@media(max-height:640px)]:hidden">
          {description}
        </p>

        <div
          aria-hidden
          className="relative mt-6 pb-24 [@media(max-height:780px)]:mt-4 [@media(min-height:641px)_and_(max-height:780px)]:pb-[90px] [@media(max-height:640px)]:pb-0"
        >
          <div className="w-[88%] rounded-3xl bg-white p-5 shadow-2xl shadow-black/40 [@media(max-height:780px)]:p-4 [@media(max-height:640px)]:w-full">
            <div className="flex items-center gap-2.5">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#7FB509] text-xs font-bold text-white">4</span>
              <div className="flex-1">
                <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-neutral-400">Question 4 of 10</p>
                <div className="mt-1 h-1 w-24 overflow-hidden rounded-full bg-neutral-100">
                  <div className="h-full w-2/5 rounded-full bg-[#7FB509]" />
                </div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-700">
                <Clock className="h-3 w-3" />
                12:40
              </span>
            </div>
            <p className="mt-4 text-base font-semibold text-neutral-900 [@media(max-height:780px)]:mt-2.5 [@media(max-height:780px)]:text-sm">
              If 3x + 6 = 24, what is the value of x?
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2 [@media(max-height:780px)]:mt-2">
              {PREVIEW_OPTIONS.map((opt, i) => (
                <div
                  key={opt}
                  className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium [@media(max-height:780px)]:py-1.5 [@media(max-height:780px)]:text-xs ${
                    i === 1 ? 'border-[#7FB509] bg-[#7FB509] text-white' : 'border-neutral-200 bg-neutral-50 text-neutral-600'
                  }`}
                >
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                      i === 1 ? 'bg-white/25 text-white' : 'bg-neutral-200 text-neutral-600'
                    }`}
                  >
                    {i === 1 ? <Check className="h-3 w-3" /> : String.fromCharCode(65 + i)}
                  </span>
                  {opt}
                </div>
              ))}
            </div>
          </div>

          <div className="absolute bottom-0 right-0 w-56 rounded-2xl border border-white/15 bg-[#1c3510]/95 px-4 py-3 shadow-xl shadow-black/40 backdrop-blur-md [@media(max-height:780px)]:py-2.5 [@media(max-height:640px)]:hidden">
            <div className="flex items-center justify-between">
              <p className="text-xs font-semibold text-white/80">Results</p>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#b6e35a]">
                <TrendingUp className="h-3 w-3" />
                80%
              </span>
            </div>
            <div className="mt-2 space-y-1.5 [@media(max-height:780px)]:mt-1.5 [@media(max-height:780px)]:space-y-1">
              {PREVIEW_SUBJECTS.map(({ label, value, color, Icon }) => (
                <div key={label} className="flex items-center gap-2">
                  <Icon className="h-3.5 w-3.5 shrink-0" style={{ color }} />
                  <span className="w-12 text-[11px] font-medium text-white/75">{label}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full" style={{ width: `${value}%`, backgroundColor: color }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 [@media(max-height:780px)]:mt-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/45">Assessments available</p>
          <ul className="mt-3 flex flex-wrap gap-2 [@media(max-height:780px)]:mt-2">
            {EXAMS.map((exam) => (
              <li key={exam} className="rounded-full border border-white/10 bg-white/[0.05] px-3 py-1 text-xs font-medium text-white/75">
                {exam}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

export default function AuthLayout({ children, ...preview }: AuthLayoutProps) {
  return (
    <div className={`${outfit.className} flex min-h-[calc(100vh-65px)]`}>
      <PreviewPanel {...preview} />
      <div className="flex flex-1 items-center justify-center bg-white px-6 py-10 lg:px-12 [@media(max-height:780px)]:py-6">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}
