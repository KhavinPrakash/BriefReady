/** Small text helpers. No AI here: same input, same output. */

const SAME: Record<string, string> = {
  "\u2018": "'", "\u2019": "'", "\u201c": '"', "\u201d": '"', "\u2013": "-", "\u2014": "-",
};

/** Lower-case, straighten quotes and collapse spaces, remembering original positions. */
function normalise(text: string): { norm: string; map: number[] } {
  let norm = "";
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let ch = SAME[text[i]] ?? text[i];
    if (/\s/.test(ch)) {
      if (norm.endsWith(" ")) continue;
      ch = " ";
    }
    const lower = ch.toLowerCase();
    norm += lower.length === 1 ? lower : ch;
    map.push(i);
  }
  return { norm, map };
}

const WORD = /[\p{L}\p{N}\p{M}]/u;

export interface Range {
  start: number;
  end: number;
}

/**
 * THE QUOTE CHECK. Finds every place where the quote really appears in the source.
 * Only case, spacing and curly quote marks may differ. Whole words only, so "form"
 * is not found inside "platform". An empty result means the quote is not real.
 */
export function findQuote(source: string, quote: string): Range[] {
  const src = normalise(source);
  const q = normalise(quote).norm.trim().replace(/^["']+|["']+$/g, "").trim();
  if (q.length < 2) return [];
  const found: Range[] = [];
  for (let at = src.norm.indexOf(q); at !== -1; at = src.norm.indexOf(q, at + 1)) {
    const last = at + q.length - 1;
    const cutsStart = at > 0 && WORD.test(q[0]) && WORD.test(src.norm[at - 1]);
    const cutsEnd =
      last + 1 < src.norm.length && WORD.test(q[q.length - 1]) && WORD.test(src.norm[last + 1]);
    if (!cutsStart && !cutsEnd) found.push({ start: src.map[at], end: src.map[last] + 1 });
  }
  return found;
}

/** The sentence around a range. A dot inside "1.5" does not end a sentence. */
export function sentenceAround(source: string, range: Range): string {
  const isEnd = (i: number) =>
    source[i] === "\n" ||
    source[i] === ";" ||
    (/[.!?]/.test(source[i]) && (i + 1 >= source.length || /\s/.test(source[i + 1])));
  let start = range.start;
  while (start > 0 && !isEnd(start - 1)) start--;
  let end = Math.max(range.end - 1, range.start);
  while (end < source.length && !isEnd(end)) end++;
  return source.slice(start, end).trim();
}

const STOP = new Set(
  ("a an and are as at be been by can could do for from has have i if in is it its like me my need needs " +
    "of on or our please should so that the their them they this to us want wants was we will with would you your " +
    "client include includes included including support required provide").split(" "),
);

function stem(word: string): string {
  if (word.length > 5 && word.endsWith("ies")) return word.slice(0, -3) + "y";
  if (word.length > 3 && word.endsWith("s") && !word.endsWith("ss")) return word.slice(0, -1);
  return word;
}

/** Meaningful words, singular and lower-case: "Online payments" -> ["online", "payment"]. */
export function keywords(text: string): string[] {
  const words = normalise(text).norm.match(/[\p{L}\p{N}\p{M}]+/gu) ?? [];
  return [...new Set(words.filter((w) => !STOP.has(w)).map(stem))];
}

export function isSubset(a: string[], b: string[]): boolean {
  return a.every((x) => b.includes(x));
}

export function straighten(text: string): string {
  return normalise(text).norm;
}
