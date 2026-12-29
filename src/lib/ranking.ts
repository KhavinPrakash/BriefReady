import type { Impact, Point } from "./types";

/** Priority = 0.4 x scope + 0.3 x cost + 0.3 x deadline. The code works this out, not the AI. */
export function priority({ scope, cost, deadline }: Impact): number {
  // Whole-number maths first, so equal scores really are equal.
  return (4 * scope + 3 * cost + 3 * deadline) / 10;
}

/** Highest priority first. Ties go to the higher scope score. */
export function byPriority(a: { impact: Impact }, b: { impact: Impact }): number {
  return priority(b.impact) - priority(a.impact) || b.impact.scope - a.impact.scope;
}

export const SHORT_LIST = 5;

export interface Question {
  pointId: string;
  text: string;
  impact: Impact;
}

export interface QuestionEdits {
  text: Record<string, string>;
  removed: string[];
  /** Point ids in the user's own order; empty until they move something. */
  order: string[];
}

export const NO_QUESTION_EDITS: QuestionEdits = { text: {}, removed: [], order: [] };

/**
 * Questions for the client. "Needs review" points are left out: asking about something
 * the AI may have made up would put words in the client's mouth.
 */
export function buildQuestions(points: Point[], edits: QuestionEdits = NO_QUESTION_EDITS): Question[] {
  const ranked = points
    .filter((p) => p.status !== "confirmed" && !p.needsReview && p.question && !edits.removed.includes(p.id))
    .sort(byPriority)
    .map((p) => ({ pointId: p.id, text: edits.text[p.id] ?? p.question, impact: p.impact }));
  if (!edits.order.length) return ranked;
  const place = (q: Question) => {
    const i = edits.order.indexOf(q.pointId);
    return i === -1 ? edits.order.length : i;
  };
  return ranked.sort((a, b) => place(a) - place(b));
}

export function questionsToText(questions: Question[]): string {
  return questions
    .filter((q) => q.text.trim())
    .map((q, i) => `${i + 1}. ${q.text.trim()}`)
    .join("\n");
}
