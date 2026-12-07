// app/quiz/[testId]/review/components/SectionBlock.tsx
// Renders a labelled section (Math / ELA / Science) with its question cards

import QuestionCard from "@/app/components/QuestionCard/QuestionCard";

interface SectionBlockProps {
  label: string;
  emoji: string;
  color: "indigo" | "emerald" | "amber" | "violet" | "green";
  questions: any[];
  allQuestions: any[];   // selectedQuiz — needed for globalIndex
  answers: Record<string, string>;
}

const BORDER_MAP = {
  indigo:  "border-indigo-200",
  emerald: "border-emerald-200",
  amber:   "border-amber-200",
  violet:  "border-violet-200",
  green:   "border-[#7FB509]/40",
};

const ICON_BG_MAP = {
  indigo:  "bg-indigo-50",
  emerald: "bg-emerald-50",
  amber:   "bg-amber-50",
  violet:  "bg-violet-50",
  green:   "bg-[#f0fce8]",
};

const TITLE_MAP = {
  indigo:  "text-indigo-600",
  emerald: "text-emerald-600",
  amber:   "text-amber-600",
  violet:  "text-violet-600",
  green:   "text-[#5a8508]",
};

const PILL_MAP = {
  indigo:  "bg-indigo-50 text-indigo-500",
  emerald: "bg-emerald-50 text-emerald-500",
  amber:   "bg-amber-50 text-amber-500",
  violet:  "bg-violet-50 text-violet-500",
  green:   "bg-[#f0fce8] text-[#5a8508]",
};

export default function SectionBlock({
  label, emoji, color, questions, allQuestions, answers,
}: SectionBlockProps) {
  if (questions.length === 0) return null;

  return (
    <div className="mb-12 max-w-full overflow-x-hidden">
      {/* Section header */}
      <div className={`flex items-center gap-3 mb-5 pb-3 border-b-2 ${BORDER_MAP[color]}`}>
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center text-xl ${ICON_BG_MAP[color]}`}>
          {emoji}
        </div>
        <h2 className={`text-xl font-extrabold ${TITLE_MAP[color]}`}>{label}</h2>
        <span className={`ml-auto text-xs font-bold px-3 py-1 rounded-full ${PILL_MAP[color]}`}>
          {questions.length} questions
        </span>
      </div>

      {/* Question cards */}
      {questions.map((questionData, i) => {
        const globalIndex = allQuestions.indexOf(questionData);
        const qAny = questionData as { id?: string; question: string; options?: string[] };
        let selectedAnswer =
          (qAny.id ? answers?.[qAny.id] : undefined) ?? answers?.[questionData.question];
        // Resolve letter → option label for this question (avoids shared-stem collisions)
        if (selectedAnswer && /^[A-D]$/i.test(String(selectedAnswer).trim()) && qAny.options?.length) {
          const L = String(selectedAnswer).trim().toUpperCase();
          const opt = qAny.options.find(
            (o) => o === L || o.startsWith(`${L}.`) || o.startsWith(`${L} `)
          );
          if (opt) {
            selectedAnswer =
              opt.startsWith(`${L}.`) || opt.startsWith(`${L} `) ? opt : `${L}. ${opt}`;
          }
        }
        return (
          <QuestionCard
            key={qAny.id || i}
            questionData={questionData}
            index={i}
            globalIndex={globalIndex}
            selectedAnswer={selectedAnswer}
            color={color}
          />
        );
      })}
    </div>
  );
}