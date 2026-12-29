'use client';

import { useState, type ReactNode } from 'react';
import { Outfit } from 'next/font/google';
import {
  BookOpen, Calculator, Check, ChevronDown, Clock, Download, FlaskConical, Home, Minus, X,
} from 'lucide-react';
import MathHtml from '@/app/components/MathHtml';
import QuestionDiagram, { diagramForQuestion } from '@/app/components/QuestionDiagram';
import QuestionImage, { questionImage } from '@/app/components/QuestionImage';
import PicturePrompt, {
  isPictureQuestion,
  looksLikeMathOption,
  optionImageSrc,
  pictureLabel,
  usesImageOptions,
  usesLargePictureChoices,
  usesVaPictureOptions,
} from '@/app/components/PicturePrompt';
import { ChoiceFace, isPictureChoice } from '@/app/components/KinderArt';
import VisualFigure from '@/app/components/VisualFigure';
import { buildElaPassageViews, type ElaPassageView } from '@/app/utils/elaPassages';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
});

type Subject = 'math' | 'ela' | 'science';
type Status = 'correct' | 'incorrect' | 'skipped';

const SUBJECTS: Record<Subject, { color: string; soft: string; text: string; Icon: typeof Calculator }> = {
  math: { color: '#4f46e5', soft: 'bg-indigo-50', text: 'text-indigo-600', Icon: Calculator },
  ela: { color: '#0d9488', soft: 'bg-teal-50', text: 'text-teal-700', Icon: BookOpen },
  science: { color: '#d97706', soft: 'bg-amber-50', text: 'text-amber-700', Icon: FlaskConical },
};

const STATUS: Record<Status, { label: string; cls: string; Icon: typeof Check }> = {
  correct: { label: 'Correct', cls: 'bg-emerald-50 text-emerald-700', Icon: Check },
  incorrect: { label: 'Incorrect', cls: 'bg-rose-50 text-rose-700', Icon: X },
  skipped: { label: 'Skipped', cls: 'bg-amber-50 text-amber-700', Icon: Minus },
};

export interface GradeReviewSection {
  key: Subject;
  label: string;
  score: number | null;
  time: string;
  skipped?: boolean;
  questions: any[];
}

function statusOf(q: any, selected: string | undefined): Status {
  if (!selected) return 'skipped';
  return selected === (q.correctAnswer || q.answer) ? 'correct' : 'incorrect';
}

function ReviewQuestion({
  q,
  number,
  subject,
  selected,
  passage,
}: {
  q: any;
  number: number;
  subject: Subject;
  selected: string | undefined;
  passage: ElaPassageView | null;
}) {
  const [showSolution, setShowSolution] = useState(false);
  const [showPassage, setShowPassage] = useState(false);
  const correct = q.correctAnswer || q.answer;
  const status = STATUS[statusOf(q, selected)];
  const theme = SUBJECTS[subject];
  const diagram = diagramForQuestion(q);
  const image = questionImage(q.question);
  const picture = isPictureQuestion(q) || q.visualKind === 'va' || q.options.some(isPictureChoice);
  const largeChoices = picture && (usesVaPictureOptions(q) || usesLargePictureChoices(q.options));
  const inlinePassage = passage ? passage.body : q.passage || q.story;
  const collapsible = subject === 'ela' && inlinePassage && !/<img|<table/i.test(inlinePassage);

  return (
    <article className="rounded-3xl border border-black/[0.05] bg-white p-4 shadow-sm md:p-6">
      <div className="mb-3 flex items-center gap-2.5">
        <span className={`flex h-8 w-8 items-center justify-center rounded-xl text-sm font-bold ${theme.soft} ${theme.text}`}>
          {number}
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-[0.16em] text-neutral-400">
          Question {number}
        </span>
        <span className={`ml-auto inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${status.cls}`}>
          <status.Icon className="h-3.5 w-3.5" />
          {status.label}
        </span>
      </div>

      {diagram && <QuestionDiagram spec={diagram} />}

      {isPictureQuestion(q) ? (
        <PicturePrompt
          stimulus={q.stimulus}
          prompt={q.question}
          grade={q.grade}
          visual={q.visual}
          story={q.story}
          passage={q.passage}
          alt={q.alt}
          speech={q.speech}
        />
      ) : (
        <>
          {inlinePassage && !collapsible && (
            <MathHtml
              as="div"
              text={inlinePassage}
              className="quiz-passage-block mb-3 overflow-x-auto rounded-2xl border border-[#d7e4c0] bg-[#f7fbe9] px-4 py-3 text-sm leading-relaxed text-[#1a2e05]"
            />
          )}
          {collapsible && (
            <div className="mb-3 rounded-2xl border border-[#d7e4c0] bg-[#f7fbe9]">
              <button
                type="button"
                onClick={() => setShowPassage((v) => !v)}
                aria-expanded={showPassage}
                className="flex w-full cursor-pointer items-center gap-2 px-4 py-2.5 text-left text-sm font-semibold text-[#4d7206]"
              >
                <BookOpen className="h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1 truncate">{passage?.title || 'Passage'}</span>
                <span className="text-xs font-medium">{showPassage ? 'Hide' : 'Show'}</span>
                <ChevronDown className={`h-4 w-4 transition-transform ${showPassage ? 'rotate-180' : ''}`} />
              </button>
              {showPassage && (
                <MathHtml
                  as="div"
                  text={inlinePassage}
                  className="quiz-passage-block px-4 pb-3 text-sm leading-relaxed text-[#1a2e05]"
                />
              )}
            </div>
          )}
          {image ? (
            <QuestionImage src={image.src} alt={image.alt || `Question ${number}`} />
          ) : (
            <MathHtml
              as="div"
              text={passage ? passage.stem : q.question}
              className="katex-question quiz-question-compact mb-4 text-base font-semibold leading-snug text-neutral-900 md:text-lg"
            />
          )}
        </>
      )}

      <ul
        className={`grid gap-2.5 ${
          q.optionLayout === 'stack'
            ? 'grid-cols-1'
            : usesVaPictureOptions(q)
            ? 'grid-cols-2 sm:grid-cols-3'
            : largeChoices && !usesImageOptions(q.options)
            ? 'grid-cols-2'
            : 'grid-cols-1 sm:grid-cols-2'
        }`}
      >
        {q.options.map((option: string, oi: number) => {
          const isCorrect = option === correct;
          const isWrongPick = option === selected && !isCorrect;
          const optionVisual = q.optionVisuals?.[oi] || null;
          const showOptLabel = q.optionShowLabels?.[oi] ?? !optionVisual;
          const imageSrc = optionImageSrc(option);
          const tile = largeChoices || optionVisual || imageSrc;
          return (
            <li
              key={oi}
              className={`flex gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium ${
                tile ? 'min-h-24 flex-col items-center justify-center text-center' : 'items-center'
              } ${
                isCorrect
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                  : isWrongPick
                  ? 'border-rose-300 bg-rose-50 text-rose-900'
                  : 'border-neutral-200 bg-neutral-50 text-neutral-600'
              }`}
            >
              <span
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isCorrect
                    ? 'bg-emerald-500 text-white'
                    : isWrongPick
                    ? 'bg-rose-500 text-white'
                    : 'bg-neutral-200 text-neutral-600'
                }`}
              >
                {isCorrect ? <Check className="h-4 w-4" /> : isWrongPick ? <X className="h-4 w-4" /> : String.fromCharCode(65 + oi)}
              </span>
              {optionVisual ? (
                <>
                  <VisualFigure visual={optionVisual} compact alt={pictureLabel(option)} />
                  {showOptLabel && <span className="text-xs font-semibold">{pictureLabel(option)}</span>}
                </>
              ) : imageSrc ? (
                <img src={imageSrc} alt={`Option ${String.fromCharCode(65 + oi)}`} className="max-h-36 w-full rounded-lg bg-white object-contain" />
              ) : isPictureChoice(option) ? (
                <ChoiceFace option={option} />
              ) : largeChoices && !looksLikeMathOption(option) ? (
                <span className="text-4xl leading-tight">{pictureLabel(option)}</span>
              ) : (
                <MathHtml
                  as="span"
                  text={option}
                  className={`min-w-0 flex-1 leading-snug ${looksLikeMathOption(option) ? 'text-lg' : ''}`}
                />
              )}
              {(isCorrect || isWrongPick) && (
                <span className="shrink-0 text-[11px] font-semibold uppercase tracking-wide opacity-75">
                  {isWrongPick ? 'Your answer' : option === selected ? 'Your answer' : 'Answer'}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {q.solution && (
        <div className="mt-4">
          <button
            type="button"
            onClick={() => setShowSolution((v) => !v)}
            aria-expanded={showSolution}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[#7FB509]/50 bg-[#f0fce8] px-4 py-1.5 text-sm font-semibold text-[#4d7206] transition-colors hover:bg-[#e3f6d3]"
          >
            {showSolution ? 'Hide solution' : 'Show solution'}
            <ChevronDown className={`h-4 w-4 transition-transform ${showSolution ? 'rotate-180' : ''}`} />
          </button>
          {showSolution && (
            <div
              className="mt-3 rounded-2xl bg-neutral-50 px-4 py-3 text-sm leading-7 text-neutral-700"
              dangerouslySetInnerHTML={{ __html: q.solution }}
            />
          )}
        </div>
      )}
    </article>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`cursor-pointer rounded-full px-3.5 py-1.5 text-sm font-semibold transition-colors ${
        active ? 'bg-[#7FB509] text-white' : 'bg-white text-neutral-600 ring-1 ring-black/[0.06] hover:bg-neutral-50'
      }`}
    >
      {children}
    </button>
  );
}

export default function GradeReviewLayout({
  title,
  studentName,
  correct,
  total,
  totalTime,
  sections,
  answers,
  insights,
  canDownload,
  onDownload,
  onFinish,
}: {
  title: string;
  studentName: string;
  correct: number;
  total: number;
  totalTime: string;
  sections: GradeReviewSection[];
  answers: Record<string, string>;
  insights?: ReactNode;
  canDownload: boolean;
  onDownload: () => void;
  onFinish: () => void;
}) {
  const [subject, setSubject] = useState<Subject | 'all'>('all');
  const [status, setStatus] = useState<Status | 'all'>('all');
  const percent = total ? Math.round((correct / total) * 100) : 0;
  const reviewable = sections.filter((s) => s.questions.length > 0);

  const visible = reviewable
    .filter((s) => subject === 'all' || s.key === subject)
    .map((s) => {
      const passages = s.key === 'ela' ? buildElaPassageViews(s.questions) : [];
      const items = s.questions
        .map((q, i) => ({ q, number: i + 1, selected: answers?.[q.question], passage: passages[i] ?? null }))
        .filter((item) => status === 'all' || statusOf(item.q, item.selected) === status);
      return { ...s, items };
    })
    .filter((s) => s.items.length > 0);

  return (
    <div
      className={`${outfit.className} min-h-[calc(100vh-65px)]`}
      style={{ background: 'linear-gradient(180deg, #f4f6f3 0%, #eef1ec 45%, #f7f8f6 100%)' }}
    >
      <div className="mx-auto grid max-w-[74rem] items-start gap-5 px-4 py-6 md:px-6 lg:grid-cols-[320px_minmax(0,1fr)] lg:py-8">
        <aside className="overflow-hidden rounded-3xl border border-black/[0.05] bg-white shadow-sm lg:[@media(min-height:720px)]:sticky lg:[@media(min-height:720px)]:top-[89px]">
          <div className="bg-gradient-to-br from-[#1f3a08] via-[#2f560c] to-[#4f7f0c] px-5 py-5 text-white">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-white/70">Test review</p>
            <h1 className="mt-1 text-xl font-extrabold capitalize tracking-tight">{title}</h1>
            {studentName && <p className="mt-0.5 text-xs text-white/65">{studentName}</p>}
            <div className="mt-4 flex items-end justify-between gap-3">
              <div>
                <p className="text-4xl font-extrabold leading-none">{percent}%</p>
                <p className="mt-1.5 text-sm text-white/75">{correct} / {total} correct</p>
              </div>
              <p className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                <Clock className="h-3.5 w-3.5" />
                {totalTime}
              </p>
            </div>
          </div>

          <div className="p-4">
            <ul className="space-y-3">
              {sections.map((s) => {
                const { color, soft, text, Icon } = SUBJECTS[s.key];
                return (
                  <li key={s.key}>
                    <div className="flex items-center gap-2.5">
                      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${soft} ${text}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-neutral-800">{s.label}</p>
                        <p className="text-xs text-neutral-400">{s.skipped ? 'Skipped' : s.time}</p>
                      </div>
                      <span className={`text-base font-extrabold ${text}`}>
                        {s.skipped || s.score == null ? '—' : `${Math.round(s.score)}%`}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-neutral-100">
                      <div className="h-full rounded-full" style={{ width: `${s.skipped ? 0 : s.score ?? 0}%`, backgroundColor: color }} />
                    </div>
                  </li>
                );
              })}
            </ul>

            <div className="mt-5 grid gap-2">
              <button
                type="button"
                onClick={onDownload}
                disabled={!canDownload}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full bg-[#7FB509] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#6a9a07] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                Download report
              </button>
              <button
                type="button"
                onClick={onFinish}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-full border border-neutral-200 bg-white px-5 py-2.5 text-sm font-semibold text-neutral-600 transition-colors hover:bg-neutral-50"
              >
                <Home className="h-4 w-4" />
                Back to home
              </button>
            </div>
          </div>
        </aside>

        <div className="min-w-0 space-y-5">
          {insights}

          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by subject">
              <Chip active={subject === 'all'} onClick={() => setSubject('all')}>All subjects</Chip>
              {reviewable.map((s) => (
                <Chip key={s.key} active={subject === s.key} onClick={() => setSubject(s.key)}>{s.label}</Chip>
              ))}
            </div>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by result">
              <Chip active={status === 'all'} onClick={() => setStatus('all')}>All results</Chip>
              {(Object.keys(STATUS) as Status[]).map((k) => (
                <Chip key={k} active={status === k} onClick={() => setStatus(k)}>{STATUS[k].label}</Chip>
              ))}
            </div>
          </div>

          {visible.length === 0 && (
            <p className="rounded-3xl bg-white px-6 py-10 text-center text-sm text-neutral-500 shadow-sm">
              No questions match these filters.
            </p>
          )}

          {visible.map((s) => {
            const { soft, text, Icon } = SUBJECTS[s.key];
            return (
              <section key={s.key} className="space-y-3">
                <div className="flex items-center gap-2.5 px-1 pt-1">
                  <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${soft} ${text}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <h2 className="text-lg font-bold text-neutral-900">{s.label}</h2>
                  <span className="ml-auto text-xs font-semibold text-neutral-400">
                    {s.items.length} {s.items.length === 1 ? 'question' : 'questions'}
                  </span>
                </div>
                {s.items.map((item) => (
                  <ReviewQuestion
                    key={item.q.id || item.number}
                    q={item.q}
                    number={item.number}
                    subject={s.key}
                    selected={item.selected}
                    passage={item.passage}
                  />
                ))}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
