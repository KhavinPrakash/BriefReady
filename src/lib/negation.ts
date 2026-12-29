import { keywords, sentenceAround, straighten, type Range } from "./text";

/** Phrases with "no" or "not" that do not rule anything out. */
const NOT_NEGATION =
  /\b(?:(?:no|not) (?:later|more|less|fewer|earlier) than|not only|no (?:rush|hurry|problem|problems|worries)|(?:don't|dont|do not) (?:forget|mind)|not (?:yet )?sure|why not)\b/g;

const CUE =
  /\b(?:no|not|without|never|none|neither|nor|cannot|can't|don't|dont|doesn't|doesnt|won't|wont|isn't|aren't|shouldn't|needn't|skip|exclude|excluding|omit|avoid|leave out|get rid of|instead of|rather than|(?:drop|remove|cancel)(?![- ]?(?:down|off|able)))\b/g;

const CLAUSE_BREAK = /[,:]|\s-\s|\b(?:but|however|just|only|instead(?! of)|though)\b/;

const clean = (text: string) => straighten(text).replace(NOT_NEGATION, (m) => " ".repeat(m.length));

/** Does the text contain any real negation word? */
export function hasNegation(text: string): boolean {
  return clean(text).search(CUE) !== -1;
}

/**
 * Is this claim ruled out by the sentence its quote came from?
 * It reads the whole sentence, so a quote that drops the "no" is still caught.
 */
export function isNegated(claim: string, source: string, range: Range): boolean {
  const wanted = keywords(claim).filter((w) => !["no", "not"].includes(w));
  if (!wanted.length) return false;
  for (const clause of clean(sentenceAround(source, range)).split(CLAUSE_BREAK)) {
    for (const cue of clause.matchAll(CUE)) {
      const before = clause.slice(0, cue.index);
      const after = clause.slice(cue.index + cue[0].length);
      const near = keywords(after).slice(0, 6);
      if (wanted.some((w) => near.includes(w))) return true; // "no online payments"
      const endsHere = /^\s*(?:be\s+)?(?:need|needed|required|necessary|wanted|want|included)?(?:\s+(?:now|yet|at all|for now))?\s*$/;
      if (endsHere.test(after) && keywords(before).some((w) => wanted.includes(w))) return true; // "payments not needed"
    }
  }
  return false;
}
