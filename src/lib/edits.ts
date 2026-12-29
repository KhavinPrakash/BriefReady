import { withMissing } from "./missing";
import { findQuote } from "./text";
import type { Point, Source, Topic } from "./types";
import { findVague, hasRealDate } from "./vague";

/** Changes the user makes on screen. The rule still holds: no proof, no "Confirmed". */

/** Why this point cannot be confirmed by hand, or null if it can. */
export function whyNotConfirm(p: Point): string | null {
  if (!p.evidence.length) return "Add the client’s words first.";
  if (p.conflict) return "Choose one of the conflicting statements.";
  if (findVague(p.requirement).length && !(p.category === "date" && hasRealDate(p.requirement))) return "Still vague. Ask the client.";
  if (p.topic === "deadline" && !p.evidence.some((e) => hasRealDate(e.quote))) return "No actual date yet. Ask the client.";
  return null;
}

export function confirmPoint(p: Point): Point {
  if (whyNotConfirm(p)) return p;
  return { ...p, status: "confirmed", needsReview: false, confirmedByUser: true, reason: "You checked this against the client’s words." };
}

/** Settles a conflict by keeping one statement. */
export function chooseStatement(p: Point, index: number): Point {
  const e = p.evidence[index];
  if (!e) return p;
  const chosen: Point = { ...p, evidence: [e], conflict: false, requirement: e.claim, excluded: e.excluded };
  return whyNotConfirm(chosen) ? { ...chosen, reason: "You chose this, but it is still open." } : { ...confirmPoint(chosen), reason: "You chose this statement." };
}

/** Saves a correction. The quote must exist in the client's text. Returns null if it does not. */
export function editPoint(
  p: Point, sources: Source[], next: { requirement: string; quote: string; excluded: boolean },
): Point | null {
  const requirement = next.requirement.trim();
  if (!requirement) return null;
  // Look in the source the point already used first, then in the others.
  const used = p.evidence[0]?.sourceId;
  for (const s of [...sources].sort((a, b) => Number(b.id === used) - Number(a.id === used))) {
    const [range] = findQuote(s.text, next.quote);
    if (!range) continue;
    return {
      ...p,
      requirement,
      excluded: next.excluded,
      status: "unclear",
      needsReview: true,
      conflict: false,
      confirmedByUser: undefined,
      reason: "You edited this. Confirm it if the client’s words support it.",
      evidence: [{ sourceId: s.id, ...range, quote: s.text.slice(range.start, range.end), claim: requirement, excluded: next.excluded }],
    };
  }
  return null;
}

/** Removes a point. If that leaves an essential topic uncovered, it comes back as Missing. */
export function removePoint(points: Point[], id: string, dismissed: Topic[]): { points: Point[]; dismissed: Topic[] } {
  const target = points.find((p) => p.id === id);
  const gone = target?.status === "missing" ? [...dismissed, target.topic] : dismissed;
  return { points: withMissing(points.filter((p) => p.id !== id), gone), dismissed: gone };
}
