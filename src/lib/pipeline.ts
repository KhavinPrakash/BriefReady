import { addVagueWords, checkPoint, skipAnswered } from "./checks";
import { mergeConflict, resolveConflicts } from "./conflicts";
import { withMissing } from "./missing";
import { EXTRACT_PROMPT, REPLY_PROMPT, VERIFY_PROMPT } from "./prompts";
import { findQuote } from "./text";
import {
  extractionSchema, replyExtractionSchema, verificationSchema,
  type AnalysisResult, type Point, type RawPoint, type Source, type Verification,
} from "./types";
import type { z } from "zod";

/** Anything that can answer a prompt with checked JSON. Tests pass in a fake one. */
export type AskModel = <T>(call: { system: string; data: unknown; schema: z.ZodType<T> }) => Promise<T>;

const VERIFY_WARNING =
  "The second check could not run, so nothing is marked Confirmed. Check each point yourself, or analyse again.";

/** Second AI pass. It only sees points whose quote is real. If it fails, nothing is confirmed. */
async function verify(
  ask: AskModel, source: Source, items: { id: string; raw: RawPoint; answering?: string }[],
): Promise<{ result: Verification; warning?: string }> {
  const real = items.filter((i) => findQuote(source.text, i.raw.quote).length > 0);
  if (!real.length) return { result: { verdicts: [], conflicts: [] } };
  try {
    const data = {
      text: source.text,
      claims: real.map(({ id, raw, answering }) => ({
        id, claim: raw.requirement, quote: raw.quote, notWanted: raw.excluded, ...(answering && { answering }),
      })),
    };
    return { result: await ask({ system: VERIFY_PROMPT, data, schema: verificationSchema }) };
  } catch {
    return { result: { verdicts: [], conflicts: [] }, warning: VERIFY_WARNING };
  }
}

/** Request text in, checked points out. */
export async function analyse(ask: AskModel, text: string): Promise<AnalysisResult> {
  const source: Source = { id: "request", text };
  const { points: raws } = await ask({ system: EXTRACT_PROMPT, data: { text }, schema: extractionSchema });
  const items = raws.slice(0, 40).map((raw, i) => ({ id: `p${i + 1}`, raw }));
  const { result, warning } = await verify(ask, source, items);

  const checked = items.flatMap(({ id, raw }) => checkPoint(id, raw, source, verdictFor(result, id)) ?? []);
  const points = withMissing(skipAnswered(addVagueWords(resolveConflicts(checked, result.conflicts), source)));
  return { sources: [source], points, warning };
}

/** A repeated or conflicting verdict counts as unsure. */
function verdictFor(v: Verification, id: string) {
  const all = v.verdicts.filter((x) => x.id === id).map((x) => x.supports);
  return all.every((x) => x === all[0]) ? all[0] : "unsure";
}

/** Reads the client's reply and changes only the points it talks about. */
export async function applyReply(
  ask: AskModel, state: { sources: Source[]; points: Point[] }, reply: string,
): Promise<AnalysisResult> {
  const n = state.sources.length;
  const source: Source = { id: `reply-${n}`, text: reply };
  const before = state.points.map((p) => ({ ...p, change: undefined }));
  const data = {
    reply,
    existingPoints: before
      .filter((p) => !p.needsReview)
      .map(({ id, topic, subject, requirement, status, question }) => ({ id, topic, subject, requirement, status, question })),
  };
  const { points: raws } = await ask({ system: REPLY_PROMPT, data, schema: replyExtractionSchema });
  const byId = new Map(before.map((p) => [p.id, p]));
  const items = raws.slice(0, 40).map((raw, i) => {
    // If the AI gave no target, a Missing point on the same topic is the natural one.
    const target = byId.get(raw.targetId) ?? before.find((p) => p.status === "missing" && p.topic === raw.topic);
    return { id: `r${n}-${i + 1}`, raw, target, answering: target?.question || target?.subject };
  });
  const { result, warning } = await verify(ask, source, items);

  const relation = new Map(items.map((i) => [i.id, i]));
  const fresh = resolveConflicts(
    items.flatMap(({ id, raw }) => checkPoint(id, raw, source, verdictFor(result, id)) ?? []),
    result.conflicts,
  );

  let points: Point[] = before;
  const used = new Set<string>();
  for (const p of fresh) {
    const info = relation.get(p.id)!;
    const target = info.target;
    const added: Point = { ...p, change: { kind: "added" } };
    const replace = (next: Point) => {
      used.add(target!.id);
      points = points.map((o) => (o.id === target!.id ? next : o));
    };
    const change = target && { kind: "updated" as const, beforeStatus: target.status, before: target.requirement };

    if (p.needsReview || !target || target.needsReview || used.has(target.id)) points = [...points, added];
    else if (target.status !== "confirmed") {
      replace({ ...p, id: target.id, category: target.category, topic: target.topic, question: p.status === "confirmed" ? "" : p.question || target.question, change });
    } else if (info.raw.relation === "contradicts") {
      replace({ ...mergeConflict([target, p]), change });
    } else points = [...points, added];
  }

  // Code rules also compare the reply with everything said before.
  const old = new Map(points.map((p) => [p.id, p]));
  points = resolveConflicts(points).map((p) => {
    const was = old.get(p.id)!;
    if (!p.conflict || was.conflict) return p;
    return { ...p, change: { kind: "updated", beforeStatus: was.status, before: was.requirement } };
  });
  return { sources: [...state.sources, source], points: withMissing(skipAnswered(points)), warning };
}
