import type { Impact, Topic } from "./types";
import { straighten, type Range } from "./text";

interface VagueGroup {
  topic: Topic;
  subject: string;
  words: string[];
  question: (words: string) => string;
  impact: Impact;
}

/** Words that sound clear but mean different things to different people. */
export const VAGUE_GROUPS: VagueGroup[] = [
  {
    topic: "deadline",
    subject: "Deadline",
    words: ["asap", "a.s.a.p", "as soon as possible", "quickly", "quick", "soon", "urgent", "urgently", "in a hurry", "right away"],
    question: () => "What exact date do you need this by?",
    impact: { scope: 1, cost: 2, deadline: 3 },
  },
  {
    topic: "design",
    subject: "Style",
    words: ["modern", "simple", "clean", "nice", "beautiful", "attractive", "sleek", "minimal", "minimalist", "professional", "premium", "elegant", "stylish", "cool", "trendy", "classy", "fancy", "eye-catching", "good looking"],
    question: (w) => `What does ${w} look like to you? Two or three examples you like would help.`,
    impact: { scope: 2, cost: 1, deadline: 1 },
  },
  {
    topic: "budget",
    subject: "Budget",
    words: ["cheap", "affordable", "low cost", "low budget", "reasonable price", "inexpensive"],
    question: () => "What budget range do you have in mind?",
    impact: { scope: 2, cost: 3, deadline: 1 },
  },
  {
    topic: "scope_size",
    subject: "Amount of work",
    words: ["a few", "a couple of", "several", "some pages", "etc", "and so on", "basic", "small", "the usual"],
    question: (w) => `You wrote ${w}. What exactly should be included, and how many?`,
    impact: { scope: 3, cost: 2, deadline: 2 },
  },
  {
    topic: "other",
    subject: "Quality",
    words: ["fast", "user-friendly", "user friendly", "easy to use", "robust", "scalable", "high quality", "seo friendly", "best"],
    question: (w) => `What do you mean by ${w}? A number or an example would help.`,
    impact: { scope: 2, cost: 1, deadline: 1 },
  },
];

const NOT_VAGUE = /\b(?:fast food|best regards|best wishes|small business(?:es)?|quick question)\b/g;
const HEDGE = /\b(?:maybe|perhaps|possibly|might|not (?:yet )?sure|tbd|to be decided|something like|i think|i guess)\b/;

const escape = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const pattern = (words: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${[...words].sort((a, b) => b.length - a.length).map(escape).join("|")})(?![\\p{L}\\p{N}])`, "gu");

export interface VagueHit extends Range {
  group: VagueGroup;
}

/** Every vague word in the text, with its position. */
export function findVague(text: string): VagueHit[] {
  // Lower-case one character at a time so that positions stay the same.
  const lower = [...Array(text.length).keys()]
    .map((i) => { const l = text[i].toLowerCase(); return l.length === 1 ? l : text[i]; })
    .join("")
    .replace(NOT_VAGUE, (m) => " ".repeat(m.length));
  return VAGUE_GROUPS.flatMap((group) =>
    [...lower.matchAll(pattern(group.words))].map((m) => ({ group, start: m.index, end: m.index + m[0].length })),
  ).sort((a, b) => a.start - b.start);
}

export const isHedged = (text: string) => HEDGE.test(straighten(text));

const MONTH = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const REAL_DATE = new RegExp(
  `\\d|\\b(?:${MONTH}|in may|by may|(?:mon|tues|wednes|thurs|fri|satur|sun)day|today|tonight|tomorrow|(?:one|two|three|four|five|six|seven|eight|nine|ten|twelve) (?:day|week|month)s?)\\b`,
);

/** "5 March" and "two weeks" say when. "Soon" does not. */
export const hasRealDate = (text: string) => REAL_DATE.test(straighten(text));
