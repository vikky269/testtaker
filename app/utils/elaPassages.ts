/**
 * Splits ELA passage sets into a passage and a standalone question stem.
 * Display-only: the original `question` string stays the answer key.
 */

export interface ElaPassageView {
  title: string;
  body: string;
  stem: string;
}

type PassageQuestion = {
  question?: string;
  passage?: string;
  story?: string;
  picture?: boolean;
  visualKind?: string;
};

const BR = /<br\s*\/?>/i;

function unwrapStem(html: string): string {
  const trimmed = html.trim();
  const wrapped = trimmed.match(/^<p>\s*<strong>([\s\S]*?)<\/strong>\s*<\/p>$/i);
  return wrapped ? wrapped[1].trim() : trimmed;
}

function cleanTitle(title: string): string {
  return title.replace(/^Passage:\s*/i, "").trim() || "Passage";
}

function splitAtLastBreak(html: string): { body: string; stem: string } | null {
  const parts = html.split(BR);
  if (parts.length < 2) return null;
  const stem = parts.pop()!.trim();
  const body = parts.join("<br>").trim();
  return body && stem ? { body, stem } : null;
}

function rangeEnd(text: string): number | null {
  const m = text.match(/questions?\s+(\d+)\s*[-–—]\s*(\d+)/i);
  if (!m) return null;
  const start = Number(m[1]);
  const end = Number(m[2]);
  return end > start ? end : null;
}

/** Parse a question that carries its own passage inline. */
function parseEmbedded(question: string): (ElaPassageView & { shared?: boolean; until?: number; numbered?: boolean }) | null {
  // Bank format: <blockquote class="quiz-passage"><strong>Title</strong><br/>Body</blockquote><p><strong>Stem</strong></p>
  const bank = question.match(/^\s*<blockquote class="quiz-passage">([\s\S]*?)<\/blockquote>([\s\S]+)$/i);
  if (bank) {
    const titled = bank[1].match(/^\s*<strong>([\s\S]*?)<\/strong>\s*<br\s*\/?>\s*([\s\S]+)$/i);
    return {
      title: titled ? cleanTitle(titled[1]) : "Passage",
      body: (titled ? titled[2] : bank[1]).trim(),
      stem: unwrapStem(bank[2]),
      shared: true,
    };
  }

  // Legacy: <p><em>Read the passage, then answer questions 1–3.</em></p><blockquote>Body</blockquote><p>Stem</p>
  const quoted = question.match(/^\s*<p>([\s\S]*?)<\/p>\s*<blockquote>([\s\S]*?)<\/blockquote>([\s\S]+)$/i);
  if (quoted) {
    const until = rangeEnd(quoted[1]);
    if (until) {
      return { title: `Passage · Questions 1–${until}`, body: quoted[2].trim(), stem: unwrapStem(quoted[3]), until };
    }
  }

  // Legacy: <h2>Use this Passage to answer Questions 1-3<h2><br>Body<br>Stem
  const heading = question.match(/^\s*<h2>([\s\S]*?)<\/?h2>\s*(?:<br\s*\/?>)?([\s\S]+)$/i);
  if (heading) {
    const until = rangeEnd(heading[1]);
    const split = splitAtLastBreak(heading[2]);
    if (until && split) return { title: `Passage · Questions 1–${until}`, ...split, until };
  }

  // Legacy: Passage 1: <br>Body<br>Stem
  const numbered = question.match(/^\s*Passage\s+(\d+):\s*<br\s*\/?>([\s\S]+)$/i);
  if (numbered) {
    const split = splitAtLastBreak(numbered[2]);
    if (split) return { title: `Passage ${numbered[1]}`, ...split, numbered: true };
  }

  return null;
}

function followsNumbered(next: string, passage: ElaPassageView): boolean {
  if (new RegExp(`\\b${passage.title}\\b`, "i").test(next)) return true;
  const body = passage.body.toLowerCase();
  const quotes = next.match(/['"‘“]([^'"‘’“”]{12,})['"’”]/g) ?? [];
  return quotes.some((q) => body.includes(q.slice(1, -1).toLowerCase()));
}

/** Returns one entry per question; null when the question has no passage set. */
export function buildElaPassageViews(questions: PassageQuestion[]): (ElaPassageView | null)[] {
  const views: (ElaPassageView | null)[] = questions.map(() => null);

  const fieldCounts = new Map<string, number>();
  for (const q of questions) {
    const field = q.passage || q.story;
    if (field) fieldCounts.set(field, (fieldCounts.get(field) ?? 0) + 1);
  }

  questions.forEach((q, i) => {
    if (q.picture || q.visualKind === "va" || typeof q.question !== "string") return;

    const field = q.passage || q.story;
    if (field && (fieldCounts.get(field) ?? 0) > 1) {
      views[i] = { title: "Passage", body: field, stem: q.question };
      return;
    }

    const parsed = parseEmbedded(q.question);
    if (!parsed) return;
    const { shared, until, numbered, ...view } = parsed;

    if (shared) {
      views[i] = view;
      return;
    }

    const related: number[] = [];
    if (until) {
      for (let j = i + 1; j < Math.min(until, questions.length); j++) {
        const next = questions[j]?.question;
        if (typeof next !== "string" || parseEmbedded(next)) break;
        related.push(j);
      }
    } else if (numbered) {
      for (let j = i + 1; j < questions.length; j++) {
        const next = questions[j]?.question;
        if (typeof next !== "string" || parseEmbedded(next) || !followsNumbered(next, view)) break;
        related.push(j);
      }
    }

    const repeats = questions.some(
      (other, j) => j !== i && typeof other.question === "string" && parseEmbedded(other.question)?.body === view.body
    );
    if (!related.length && !repeats) return;

    views[i] = view;
    for (const j of related) {
      views[j] = { ...view, stem: questions[j].question as string };
    }
  });

  return views;
}
