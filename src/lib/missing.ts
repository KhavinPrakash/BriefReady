import type { Category, Impact, Point, Topic } from "./types";

/** Topics almost every project needs. If nobody mentioned one, we ask. */
const ESSENTIAL: { topic: Topic; category: Category; subject: string; question: string; impact: Impact }[] = [
  { topic: "deliverable", category: "deliverable", subject: "What to deliver", question: "What exactly do you need delivered at the end?", impact: { scope: 3, cost: 3, deadline: 3 } },
  { topic: "scope_size", category: "deliverable", subject: "Pages or items", question: "Which pages, screens or items do you need, and what should each one do?", impact: { scope: 3, cost: 3, deadline: 2 } },
  { topic: "budget", category: "constraint", subject: "Budget", question: "What budget range do you have in mind?", impact: { scope: 2, cost: 3, deadline: 1 } },
  { topic: "content", category: "responsibility", subject: "Text and photos", question: "Who will provide the text, photos and logo, and by when?", impact: { scope: 2, cost: 2, deadline: 3 } },
  { topic: "deadline", category: "date", subject: "Deadline", question: "What date do you need this by?", impact: { scope: 1, cost: 2, deadline: 3 } },
  { topic: "acceptance", category: "constraint", subject: "When it is finished", question: "How will we agree that the work is finished, and who signs it off?", impact: { scope: 2, cost: 1, deadline: 2 } },
  { topic: "design", category: "constraint", subject: "Style", question: "Do you have brand colours, or examples you like?", impact: { scope: 1, cost: 1, deadline: 1 } },
];

/** Adds a Missing point for every essential topic that nothing covers. */
export function withMissing(points: Point[], dismissed: Topic[] = []): Point[] {
  const covered = new Set(points.map((p) => p.topic));
  const gaps = ESSENTIAL.filter((e) => !covered.has(e.topic) && !dismissed.includes(e.topic)).map(
    (e): Point => ({
      id: `missing-${e.topic}`,
      category: e.category,
      topic: e.topic,
      subject: e.subject,
      requirement: "To be confirmed",
      status: "missing",
      excluded: false,
      needsReview: false,
      conflict: false,
      reason: "No statement found about this.",
      evidence: [],
      question: e.question,
      impact: e.impact,
    }),
  );
  return [...points, ...gaps];
}
