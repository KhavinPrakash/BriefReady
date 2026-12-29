import type { Point } from "./types";

export const TBC = "To be confirmed";

export interface BriefSection {
  key: string;
  title: string;
  text: string;
}

const isItem = (p: Point) => p.category === "deliverable" || p.category === "feature";

/**
 * Builds the draft from the points. Only Confirmed details are written out. Open points
 * with a question appear by name as "To be confirmed". "Needs review" points stay out completely.
 */
export function buildBrief(points: Point[]): BriefSection[] {
  const confirmed = points.filter((p) => p.status === "confirmed");
  const wanted = confirmed.filter((p) => !p.excluded);
  const open = points.filter((p) => p.status !== "confirmed" && !p.needsReview && p.question);

  const section = (key: string, title: string, category: Point["category"]): BriefSection => {
    const names = [...new Set(open.filter((p) => p.category === category).map((p) => p.subject))];
    const lines = [
      ...wanted.filter((p) => p.category === category).map((p) => `- ${p.requirement}`),
      ...names.map((name) => `- ${name}: ${TBC}`),
    ];
    return { key, title, text: lines.join("\n") || TBC };
  };

  const excluded = confirmed.filter((p) => p.excluded);
  const items = wanted.filter(isItem);
  return [
    section("deliverables", "Deliverables", "deliverable"),
    section("features", "Features", "feature"),
    { key: "excluded", title: "Not included", text: excluded.map((p) => `- ${p.requirement}`).join("\n") || TBC },
    section("constraints", "Constraints", "constraint"),
    section("dates", "Dates", "date"),
    section("responsibilities", "Responsibilities", "responsibility"),
    { key: "checklist", title: "Deliverables checklist", text: items.map((p) => `[ ] ${p.requirement}`).join("\n") || TBC },
  ];
}

export function briefToText(sections: BriefSection[], edits: Record<string, string> = {}): string {
  return ["PROJECT BRIEF (DRAFT)", ...sections.map((s) => `${s.title}\n${(edits[s.key] ?? s.text).trim() || TBC}`)].join("\n\n");
}
