import { isSubset, keywords, straighten } from "./text";
import type { Impact, Point, Topic } from "./types";

/** A project has one of each of these, so two different values clash. */
const ONE_VALUE: Topic[] = ["deadline", "budget", "scope_size"];
const NUMBERS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const VALUE = /\d[\d,.]*|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|mon|tue|wed|thu|fri|sat|sun)[a-z]*\b|\b[a-z]+\b/g;
const NAME = /^(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|(?:mon|tues|wednes|thurs|fri|satur|sun)day|tomorrow|today)$/;

/** Numbers, months and weekdays: "5th March" -> ["5", "mar"]. */
function values(text: string): string[] {
  const out: string[] = [];
  for (const [word] of straighten(text).replace(/(\d)(st|nd|rd|th)\b/g, "$1").matchAll(VALUE)) {
    if (/^\d/.test(word)) out.push(word.replace(/,/g, "").replace(/\.$/, ""));
    else if (NUMBERS.includes(word)) out.push(String(NUMBERS.indexOf(word)));
    else if (NAME.test(word)) out.push(word.slice(0, 3));
  }
  return out;
}

const quotes = (p: Point) => p.evidence.map((e) => e.quote).join(" ");

/** Do two checked points contradict each other? */
export function contradicts(a: Point, b: Point): boolean {
  if (a.excluded !== b.excluded) {
    const [x, y] = [keywords(a.subject), keywords(b.subject)];
    return x.length > 0 && y.length > 0 && (isSubset(x, y) || isSubset(y, x));
  }
  if (a.topic === b.topic && ONE_VALUE.includes(a.topic)) {
    const [x, y] = [values(quotes(a)), values(quotes(b))];
    return x.length > 0 && y.length > 0 && !isSubset(x, y) && !isSubset(y, x);
  }
  return false;
}

const max = (points: Point[], key: keyof Impact) => Math.max(...points.map((p) => p.impact[key]));

/** Joins contradicting points into one Unclear point that shows every quote. */
export function mergeConflict(group: Point[]): Point {
  const evidence = group
    .flatMap((p) => p.evidence)
    .filter((e, i, all) => all.findIndex((o) => o.sourceId === e.sourceId && o.start === e.start && o.end === e.end) === i);
  const said = evidence.map((e) => `“${e.quote}”`).join(" and ");
  return {
    ...group[0],
    requirement: evidence.map((e) => (e.excluded ? `Not wanted: ${e.claim}` : e.claim)).join(" / "),
    status: "unclear",
    excluded: false,
    needsReview: false,
    conflict: true,
    confirmedByUser: undefined,
    reason: "These statements conflict.",
    evidence,
    question: `You wrote ${said}. Which one is right?`,
    impact: { scope: max(group, "scope"), cost: max(group, "cost"), deadline: max(group, "deadline") },
  };
}

/** Finds conflicts by code rules, adds those the AI reported, and merges each group. */
export function resolveConflicts(points: Point[], reported: string[][] = []): Point[] {
  const usable = points.filter((p) => !p.needsReview && p.evidence.length > 0);
  const groupOf = new Map(usable.map((p) => [p.id, p.id]));
  const join = (a: string, b: string) => {
    const [x, y] = [groupOf.get(a)!, groupOf.get(b)!];
    for (const [id, g] of groupOf) if (g === y) groupOf.set(id, x);
  };
  usable.forEach((a, i) => usable.slice(i + 1).forEach((b) => contradicts(a, b) && join(a.id, b.id)));
  for (const ids of reported) {
    const known = ids.filter((id) => groupOf.has(id));
    known.slice(1).forEach((id) => join(known[0], id));
  }
  const done = new Set<string>();
  return points.flatMap((p) => {
    const g = groupOf.get(p.id);
    if (!g) return [p];
    if (done.has(g)) return [];
    done.add(g);
    const members = usable.filter((m) => groupOf.get(m.id) === g);
    return [members.length > 1 ? mergeConflict(members) : p];
  });
}
