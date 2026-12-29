import { hasNegation, isNegated } from "./negation";
import { findQuote, sentenceAround, straighten } from "./text";
import type { Evidence, Point, RawPoint, Source, Verification } from "./types";
import { findVague, hasRealDate, isHedged, type VagueHit } from "./vague";

export type Verdict = Verification["verdicts"][number]["supports"];

const review = (p: Point, reason: string): Point => ({ ...p, status: "unclear", needsReview: true, reason });

/** Names an unwanted thing without "no", so the screen never says "Not wanted: no payments". */
function unwanted(raw: RawPoint, subject: string): string {
  const text = raw.requirement.trim() && !hasNegation(raw.requirement) ? raw.requirement.trim() : subject;
  const name = text.replace(/^(?:no|without)\s+/i, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

const DELIVERY = /\b(?:live|launch(?:ed|es)?|ready|deliver(?:y|ed)?|deadline|finish(?:ed)?|complet(?:e|ed|ion)|done|publish(?:ed)?|online|need (?:it|this))\b/i;
const MILESTONE = /\b(?:draft|design|mock-?ups?|content|text|photos?|images?|logo|prototype|beta|first|phase|review|meeting|payment)\b/i;

/** "Live by 5 March" is a deadline even if the AI files it under "other", so two of them can be compared. */
function isDeliveryDate(raw: RawPoint): boolean {
  if (raw.category !== "date") return false;
  const said = `${raw.requirement} ${raw.quote}`;
  return raw.topic === "other" && DELIVERY.test(said) && !MILESTONE.test(said);
}

/**
 * Decides the label for one AI point. The AI's label can only be lowered here,
 * never raised, so "Confirmed" always means every check passed.
 * Returns null for a "missing" claim: our own code looks for gaps instead.
 */
export function checkPoint(id: string, raw: RawPoint, source: Source, verdict: Verdict | undefined): Point | null {
  if (raw.status === "missing" && !raw.quote.trim()) return null;

  const isItem = raw.category === "deliverable" || raw.category === "feature";
  const subject = raw.subject.trim() || raw.requirement.trim();
  const point: Point = {
    id,
    category: raw.category,
    topic: isDeliveryDate(raw) ? "deadline" : raw.topic,
    subject: (subject.charAt(0).toUpperCase() + subject.slice(1)).slice(0, 200),
    requirement: (raw.excluded ? unwanted(raw, subject) : raw.requirement.trim() || subject).slice(0, 500),
    status: raw.status === "confirmed" ? "confirmed" : "unclear",
    excluded: raw.excluded,
    needsReview: false,
    conflict: false,
    reason: raw.status === "confirmed" ? "The client wrote this." : "The client’s words leave this open.",
    evidence: [],
    question: raw.question.trim().slice(0, 500),
    impact: raw.impact,
  };

  // Check 1: do these exact words exist in the text?
  const [range] = findQuote(source.text, raw.quote);
  if (!range) return review(point, "The AI could not show the client’s words for this.");
  const quote = source.text.slice(range.start, range.end);
  const evidence: Evidence = { sourceId: source.id, ...range, quote, claim: point.requirement, excluded: raw.excluded };
  point.evidence = [evidence];

  // Check 2: did the second AI pass agree that the quote supports the claim?
  if (verdict !== "yes") {
    return review(point, verdict === undefined ? "The meaning of this quote was not checked." : "The quote may not support this point.");
  }

  // Check 3: "no payments" must never become a payments feature.
  const sentence = sentenceAround(source.text, range);
  if (raw.excluded && !hasNegation(sentence)) {
    return review(point, "Marked as not wanted, but the client’s sentence does not clearly say so.");
  }
  if (!raw.excluded && raw.category !== "date") {
    const claimSaysNo = hasNegation(raw.requirement);
    if (findQuote(source.text, raw.quote).every((r) => isNegated(raw.subject, source.text, r))) {
      if (isItem) {
        point.excluded = evidence.excluded = true;
        point.requirement = evidence.claim = unwanted(raw, subject).slice(0, 500);
        if (!claimSaysNo) return review(point, "The client’s sentence seems to rule this out.");
      } else if (!claimSaysNo) {
        return review(point, "The client’s sentence seems to rule this out.");
      }
    }
  }

  // Check 4: vague words are never a confirmed requirement.
  const vague = findVague(raw.requirement)[0] ?? (isOnlyVague(quote) ? findVague(quote)[0] : undefined);
  if (vague && !(raw.category === "date" && hasRealDate(quote))) return askAboutVague(point, [vagueWord(quote, vague, raw.requirement)], vague);
  if (point.topic === "deadline" && !hasRealDate(quote)) {
    return { ...point, status: "unclear", reason: "No actual date is given.", question: point.question || "What exact date do you need this by?" };
  }
  if (isHedged(quote) || isHedged(`${sentence.slice(0, sentence.indexOf(quote)).split(/[,:]|\bbut\b/).pop()}`)) {
    return { ...point, status: "unclear", reason: "The client sounds undecided.", question: point.question || `You wrote “${sentence}”. Should this be included?` };
  }

  if (point.status === "unclear" && !point.question) point.question = `You wrote “${quote}”. Could you give more detail?`;
  return point;
}

function isOnlyVague(quote: string): boolean {
  let rest = quote;
  for (const hit of findVague(quote).reverse()) rest = rest.slice(0, hit.start) + rest.slice(hit.end);
  return rest !== quote && !/[\p{L}\p{N}]/u.test(rest.replace(/\b(?:a|an|the|it|is|and|or|very|really|looking|look|as|please)\b/gi, ""));
}

function vagueWord(quote: string, hit: VagueHit, requirement: string): string {
  const inQuote = findVague(quote).find((h) => h.group === hit.group);
  return inQuote ? quote.slice(inQuote.start, inQuote.end) : requirement.slice(hit.start, hit.end);
}

const list = (words: string[]) => words.map((w) => `“${w}”`).join(", ").replace(/, ([^,]*)$/, " and $1");

function askAboutVague(point: Point, words: string[], hit: VagueHit): Point {
  return {
    ...point,
    status: "unclear",
    reason: `${list(words)} can mean different things.`,
    question: point.question || hit.group.question(list(words)),
  };
}

/** "ASAP" needs no question once the client has also given a real date. The same goes for "cheap" and a budget. */
export function skipAnswered(points: Point[]): Point[] {
  const isLoose = (p: Point) => p.status === "unclear" && !p.conflict && !p.needsReview && !p.evidence.some((e) => /\d/.test(e.quote));
  return points.map((p) => {
    const answered = points.some((o) => o !== p && o.topic === p.topic && (o.status === "confirmed" || o.conflict));
    if (!["deadline", "budget"].includes(p.topic) || !isLoose(p) || !p.question || !answered) return p;
    return { ...p, question: "", reason: "This is vague, but the client also gave something specific." };
  });
}

/** Makes sure every vague word in the request is flagged, even if the AI skipped it. */
export function addVagueWords(points: Point[], source: Source): Point[] {
  const result = [...points];
  const hits = findVague(source.text);
  for (const group of new Set(hits.map((h) => h.group))) {
    // "ASAP, by 5 March": still flag ASAP, but the date answers it, so do not ask.
    const answered = ["deadline", "budget"].includes(group.topic) && result.some((p) => p.topic === group.topic && (p.status === "confirmed" || p.conflict));

    const open = hits.filter(
      (h) =>
        h.group === group &&
        !result.some(
          (p) => p.status === "unclear" && !p.needsReview &&
            p.evidence.some((e) => e.sourceId === source.id && e.start <= h.start && e.end >= h.end) &&
            (p.topic === group.topic || straighten(p.requirement).includes(straighten(source.text.slice(h.start, h.end)))),
        ),
    );
    const seen = new Set<string>();
    const fresh = open.filter((h) => {
      const w = straighten(source.text.slice(h.start, h.end));
      return !seen.has(w) && seen.add(w);
    });
    if (!fresh.length) continue;

    const words = fresh.map((h) => source.text.slice(h.start, h.end));
    const evidence = fresh.map((h, i): Evidence => ({
      sourceId: source.id, start: h.start, end: h.end, quote: words[i], claim: words[i], excluded: false,
    }));
    const base: Point = {
      id: `vague-${group.topic}`,
      category: group.topic === "deadline" ? "date" : group.topic === "scope_size" ? "deliverable" : "constraint",
      topic: group.topic,
      subject: group.subject,
      requirement: words.join(", "),
      status: "unclear",
      excluded: false,
      needsReview: false,
      conflict: false,
      reason: "",
      evidence,
      question: "",
      impact: group.impact,
    };
    result.push(
      answered
        ? { ...base, subject: `${group.subject} wording`, reason: `${list(words)} is vague, but the client also gave something specific.` }
        : askAboutVague(base, words, fresh[0]),
    );
  }
  return result;
}
