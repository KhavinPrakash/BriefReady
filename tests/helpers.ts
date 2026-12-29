import type { AskModel } from "@/lib/pipeline";
import type { RawPoint, RawReplyPoint, Verification } from "@/lib/types";

export const raw = (over: Partial<RawPoint>): RawPoint => ({
  category: "feature", topic: "feature", subject: "Thing", requirement: "Thing", status: "confirmed",
  excluded: false, quote: "", question: "", impact: { scope: 1, cost: 1, deadline: 1 }, ...over,
});

export const rawReply = (over: Partial<RawReplyPoint>): RawReplyPoint => ({
  ...raw(over), targetId: "", relation: "answers", ...over,
});

type Verify = Partial<Verification> | Error | "all-yes";

/** Stands in for Gemini: first call returns the points, second the verdicts. */
export function fakeModel(points: unknown[], verify: Verify = "all-yes"): AskModel & { calls: { system: string; data: any }[] } {
  const calls: { system: string; data: any }[] = [];
  const ask = async ({ system, data, schema }: any) => {
    calls.push({ system, data });
    if (calls.length === 1) return schema.parse({ points });
    if (verify instanceof Error) throw verify;
    const yes = data.claims.map((c: any) => ({ id: c.id, supports: "yes" }));
    return schema.parse({ verdicts: yes, conflicts: [], ...(verify === "all-yes" ? {} : verify) });
  };
  return Object.assign(ask, { calls }) as any;
}
