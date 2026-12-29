import { describe, expect, it } from "vitest";
import { analyse, applyReply } from "@/lib/pipeline";
import { fakeModel, raw, rawReply } from "./helpers";

const start = () =>
  analyse(
    fakeModel([
      raw({ category: "deliverable", topic: "deliverable", subject: "Website", requirement: "Website", quote: "website" }),
      raw({ subject: "Blog", requirement: "Blog", quote: "blog" }),
    ]),
    "Build a website with a blog quickly.",
  );
const deadline = { category: "date", topic: "deadline", subject: "Deadline" } as const;

describe("client reply", () => {
  it("confirms an answered point, shows the change, and leaves the rest alone", async () => {
    const before = await start();
    const ask = fakeModel([rawReply({ ...deadline, requirement: "Live by 5 March", quote: "5 March", targetId: "vague-deadline" })]);
    const after = await applyReply(ask, before, "5 March works.");
    expect(after.points.find((p) => p.topic === "deadline")).toMatchObject({
      id: "vague-deadline", status: "confirmed", change: { kind: "updated", beforeStatus: "unclear", before: "quickly" },
    });
    expect(after.points.filter((p) => p.change)).toHaveLength(1);
    expect(after.points).toHaveLength(before.points.length);
    expect(after.sources.map((s) => s.id)).toEqual(["request", "reply-1"]);
  });

  it("fills a Missing point by topic when the AI gives no target", async () => {
    const ask = fakeModel([rawReply({ category: "constraint", topic: "budget", subject: "Budget", requirement: "Budget is 20,000", quote: "20,000" })]);
    const after = await applyReply(ask, await start(), "20,000 rupees");
    expect(after.points.filter((p) => p.topic === "budget")).toEqual([expect.objectContaining({ id: "missing-budget", status: "confirmed" })]);
  });

  it("keeps the point open when the reply is still vague", async () => {
    const ask = fakeModel([rawReply({ ...deadline, requirement: "Soon", quote: "soon", targetId: "vague-deadline" })]);
    const after = await applyReply(ask, await start(), "As soon as you can, soon");
    expect(after.points.find((p) => p.topic === "deadline")?.status).toBe("unclear");
  });

  it("does not accept a quote taken from the old request", async () => {
    const ask = fakeModel([rawReply({ ...deadline, requirement: "Quickly", quote: "quickly", targetId: "vague-deadline" })]);
    const after = await applyReply(ask, await start(), "Thanks!");
    expect(after.points.at(-1)).toMatchObject({ needsReview: true });
    expect(after.points.find((p) => p.id === "vague-deadline")?.change).toBeUndefined();
  });

  it("shows both quotes when the reply goes against a Confirmed point", async () => {
    const ask = fakeModel([rawReply({ subject: "Blog", requirement: "Blog", quote: "no blog", excluded: true, targetId: "p2", relation: "contradicts" })]);
    const after = await applyReply(ask, await start(), "Sorry, no blog.");
    const blog = after.points.find((p) => p.id === "p2")!;
    expect(blog).toMatchObject({ status: "unclear", conflict: true, change: { beforeStatus: "confirmed" } });
    expect(blog.evidence.map((e) => e.sourceId)).toEqual(["request", "reply-1"]);
  });

  it("finds that clash by code even if the AI calls it new", async () => {
    const ask = fakeModel([rawReply({ subject: "Blog", requirement: "Blog", quote: "no blog", excluded: true, relation: "adds" })]);
    const after = await applyReply(ask, await start(), "Sorry, no blog.");
    expect(after.points.find((p) => p.id === "p2")).toMatchObject({ conflict: true, change: { kind: "updated" } });
  });
});
