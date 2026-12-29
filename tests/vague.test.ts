import { describe, expect, it } from "vitest";
import { briefToText, buildBrief } from "@/lib/brief";
import { analyse } from "@/lib/pipeline";
import { findVague } from "@/lib/vague";
import { fakeModel, raw } from "./helpers";

const words = (t: string) => findVague(t).map((h) => t.slice(h.start, h.end));
const site = raw({ category: "deliverable", topic: "deliverable", subject: "Website", requirement: "Website", quote: "website" });

describe("vague words", () => {
  it("finds whole words only", () => {
    expect(words("A Modern, simple site ASAP")).toEqual(["Modern", "simple", "ASAP"]);
    expect(words("Modernise our fast food shop's quicksand page")).toEqual([]);
  });

  it("handles 'Build a modern website quickly.' as planned, inventing nothing", async () => {
    const { points } = await analyse(fakeModel([site]), "Build a modern website quickly.");
    expect(points.filter((p) => p.status === "confirmed").map((p) => p.requirement)).toEqual(["Website"]);
    expect(points.find((p) => p.topic === "design")).toMatchObject({ status: "unclear", requirement: "modern" });
    expect(points.find((p) => p.topic === "deadline")).toMatchObject({ status: "unclear", requirement: "quickly" });
    expect(points.filter((p) => p.status === "missing").map((p) => p.topic)).toEqual(["scope_size", "budget", "content", "acceptance"]);
    const brief = briefToText(buildBrief(points));
    expect(brief).toContain("Deadline: To be confirmed");
    expect(brief).toContain("[ ] Website");
    expect(brief).not.toMatch(/modern|quickly/);
  });

  it("lowers a vague point the AI called confirmed", async () => {
    const { points } = await analyse(
      fakeModel([
        raw({ category: "constraint", topic: "design", subject: "Style", requirement: "Modern design", quote: "modern" }),
        raw({ category: "date", topic: "deadline", subject: "Deadline", requirement: "Before the festival", quote: "before the festival" }),
      ]),
      "A modern site before the festival",
    );
    expect(points[0]).toMatchObject({ status: "unclear", needsReview: false });
    expect(points[1]).toMatchObject({ status: "unclear", needsReview: false });
    expect(points.filter((p) => p.topic === "design")).toHaveLength(1);
  });

  it("flags 'ASAP' but does not ask about it when a real date is given", async () => {
    const d = raw({ category: "date", topic: "deadline", subject: "Deadline", requirement: "Live by 5 March", quote: "by 5 March" });
    const { points } = await analyse(fakeModel([d]), "Need it ASAP, by 5 March");
    expect(points[0].status).toBe("confirmed");
    expect(points.find((p) => p.id === "vague-deadline")).toMatchObject({ status: "unclear", requirement: "ASAP", question: "" });
    expect(buildBrief(points).find((s) => s.key === "dates")?.text).toBe("- Live by 5 March");
  });

  it("also skips the question when the AI itself reported 'ASAP'", async () => {
    const at = { category: "date", topic: "deadline", subject: "Deadline" } as const;
    const { points } = await analyse(
      fakeModel([
        raw({ ...at, requirement: "Needed ASAP", quote: "ASAP", status: "unclear", question: "Which date?" }),
        raw({ ...at, requirement: "Live by 5 March", quote: "by 5 March" }),
      ]),
      "Need it ASAP, by 5 March",
    );
    expect(points[0]).toMatchObject({ status: "unclear", question: "" });
    expect(points[1].status).toBe("confirmed");
  });

  it("treats 'maybe' as undecided", async () => {
    const blog = raw({ subject: "Blog", requirement: "Blog", quote: "a blog" });
    const { points } = await analyse(fakeModel([blog]), "A website and maybe a blog");
    expect(points[0].status).toBe("unclear");
  });

  it("invents nothing when the AI finds nothing", async () => {
    const { points } = await analyse(fakeModel([]), "hello");
    expect(points.every((p) => p.status === "missing")).toBe(true);
  });
});
