import { z } from "zod";

/** Limits shared by the browser and the server. */
export const MAX_INPUT = 4000;
export const MAX_REPLIES = 5;
export const MAX_POINTS = 80;

export const CATEGORIES = ["deliverable", "feature", "constraint", "date", "responsibility"] as const;

/** What a point is about. Used to find gaps and to compare statements. */
export const TOPICS = [
  "deliverable",
  "scope_size",
  "feature",
  "design",
  "content",
  "deadline",
  "budget",
  "acceptance",
  "hosting",
  "audience",
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];
export type Topic = (typeof TOPICS)[number];
export type Status = "confirmed" | "unclear" | "missing";

const score = z.number().int().min(0).max(3);
export const impactSchema = z.object({ scope: score, cost: score, deadline: score });
export type Impact = z.infer<typeof impactSchema>;

/** One point exactly as the AI returns it. Nothing here is trusted yet. */
export const rawPointSchema = z.object({
  category: z.enum(CATEGORIES),
  topic: z.enum(TOPICS),
  subject: z.string().describe("1-4 word name of the thing, e.g. 'contact form'"),
  requirement: z.string().describe("Short plain statement of what the client said"),
  status: z.enum(["confirmed", "unclear", "missing"]),
  excluded: z.boolean().describe("true if the client says they do NOT want this"),
  quote: z.string().describe("Exact words copied from the text; empty if missing"),
  question: z.string().describe("One short question for the client; empty if confirmed"),
  impact: impactSchema,
});
export type RawPoint = z.infer<typeof rawPointSchema>;
export const extractionSchema = z.object({ points: z.array(rawPointSchema) });

/** Same, for a client reply: each point may answer an existing one. */
export const rawReplyPointSchema = rawPointSchema.extend({
  targetId: z.string().describe("id of the existing point this is about, or empty"),
  relation: z.enum(["answers", "contradicts", "adds"]),
});
export type RawReplyPoint = z.infer<typeof rawReplyPointSchema>;
export const replyExtractionSchema = z.object({ points: z.array(rawReplyPointSchema) });

/** Result of the second AI pass, the meaning check. */
export const verificationSchema = z.object({
  verdicts: z.array(z.object({ id: z.string(), supports: z.enum(["yes", "no", "unsure"]) })),
  conflicts: z.array(z.array(z.string())).describe("Groups of ids that contradict each other"),
});
export type Verification = z.infer<typeof verificationSchema>;

const short = z.string().max(1000);

/** Words found in one of the texts, with where they were found. */
export const evidenceSchema = z.object({
  sourceId: z.string().max(20),
  start: z.number().int().min(0),
  end: z.number().int().min(0),
  quote: z.string().max(MAX_INPUT),
  /** What this quote says. Shown when two quotes conflict. */
  claim: short,
  excluded: z.boolean(),
});
export type Evidence = z.infer<typeof evidenceSchema>;

/** A point after our own checks. This is what the screen shows. */
export const pointSchema = z.object({
  id: z.string().max(40),
  category: z.enum(CATEGORIES),
  topic: z.enum(TOPICS),
  subject: short,
  requirement: short,
  status: z.enum(["confirmed", "unclear", "missing"]),
  excluded: z.boolean(),
  needsReview: z.boolean(),
  conflict: z.boolean(),
  /** Plain-language reason for the label. */
  reason: short,
  evidence: z.array(evidenceSchema).max(20),
  question: short,
  impact: impactSchema,
  confirmedByUser: z.boolean().optional(),
  change: z
    .object({
      kind: z.enum(["added", "updated"]),
      beforeStatus: z.enum(["confirmed", "unclear", "missing"]).optional(),
      before: short.optional(),
    })
    .optional(),
});
export type Point = z.infer<typeof pointSchema>;

export const sourceSchema = z.object({
  id: z.string().max(20),
  text: z.string().min(1).max(MAX_INPUT),
});
export type Source = z.infer<typeof sourceSchema>;

/** Checked for blank text but not trimmed: the request is kept exactly as pasted. */
const pasted = z.string().max(MAX_INPUT).refine((t) => t.trim().length > 0);

export const analyseBodySchema = z.object({ text: pasted });
export const replyBodySchema = z.object({
  sources: z.array(sourceSchema).min(1).max(MAX_REPLIES),
  points: z.array(pointSchema).max(MAX_POINTS),
  reply: pasted,
});

export interface AnalysisResult {
  sources: Source[];
  points: Point[];
  /** Set when the second check could not run. */
  warning?: string;
}
