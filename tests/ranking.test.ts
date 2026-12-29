import { describe, expect, it } from "vitest";
import { withMissing } from "@/lib/missing";
import { buildQuestions, byPriority, priority, questionsToText } from "@/lib/ranking";

const impact = (scope: number, cost: number, deadline: number) => ({ scope, cost, deadline });

describe("ranking", () => {
  it("matches the worked examples in the plan", () => {
    expect(priority(impact(3, 3, 2))).toBe(2.7);
    expect(priority(impact(1, 2, 3))).toBe(1.9);
    expect(priority(impact(1, 0, 0))).toBe(0.4);
  });
  it("gives ties to the higher scope score", () => {
    const [a, b] = [{ impact: impact(0, 3, 1) }, { impact: impact(3, 0, 0) }]; // both 1.2
    expect(priority(a.impact)).toBe(priority(b.impact));
    expect([a, b].sort(byPriority)).toEqual([b, a]);
  });
  it("sorts questions, and keeps user wording, order and removals", () => {
    const points = withMissing([]);
    const auto = buildQuestions(points);
    const scores = auto.map((q) => priority(q.impact));
    expect(scores).toEqual([...scores].sort((a, b) => b - a));

    const [a, b, c] = auto.map((q) => q.pointId);
    const mine = buildQuestions(points, { text: { [b]: "My words?" }, removed: [c], order: [b, a] });
    expect(mine.slice(0, 2).map((q) => q.pointId)).toEqual([b, a]);
    expect(mine.some((q) => q.pointId === c)).toBe(false);
    expect(questionsToText(mine)).toMatch(/^1\. My words\?\n2\. /);
  });
  it("does not ask the client about something the AI may have invented", () => {
    const points = withMissing([]).map((p) => ({ ...p, needsReview: true }));
    expect(buildQuestions(points)).toEqual([]);
  });
});
