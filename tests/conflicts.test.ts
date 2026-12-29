import { describe, expect, it } from "vitest";
import { analyse } from "@/lib/pipeline";
import { fakeModel, raw } from "./helpers";

const date = (quote: string) => raw({ category: "date", topic: "deadline", subject: "Deadline", requirement: `Live by ${quote}`, quote });

describe("conflicts", () => {
  it("shows two different deadlines together as one Unclear point", async () => {
    const { points } = await analyse(fakeModel([date("5 March"), date("20 March")]), "Launch by 5 March. It must be live by 20 March.");
    const dates = points.filter((p) => p.topic === "deadline");
    expect(dates).toHaveLength(1);
    expect(dates[0]).toMatchObject({ status: "unclear", conflict: true, needsReview: false });
    expect(dates[0].evidence.map((e) => e.quote)).toEqual(["5 March", "20 March"]);
    expect(dates[0].question).toMatch(/5 March.*20 March/);
  });
  it("compares delivery dates even when the AI files one under 'other'", async () => {
    const live = raw({ category: "date", topic: "other", subject: "Live date", requirement: "It must be live by 5 March", quote: "live by 5 March" });
    const final = raw({ category: "date", topic: "deadline", subject: "Final delivery", requirement: "Final delivery is 20 March", quote: "Final delivery is 20 March" });
    const { points } = await analyse(fakeModel([live, final]), "It must be live by 5 March. Final delivery is 20 March.");
    expect(points[0]).toMatchObject({ status: "unclear", conflict: true });
    expect(points.some((p) => p.status === "confirmed")).toBe(false);
  });
  it("leaves other milestones alone", async () => {
    const photos = raw({ category: "date", topic: "other", subject: "Photos", requirement: "Photos ready by 1 March", quote: "photos ready by 1 March" });
    const { points } = await analyse(fakeModel([photos, date("20 March")]), "I will have photos ready by 1 March. Live by 20 March.");
    expect(points.slice(0, 2).map((p) => p.status)).toEqual(["confirmed", "confirmed"]);
  });
  it("does not see a conflict when the same date is written two ways", async () => {
    const { points } = await analyse(fakeModel([date("5 March"), date("March 5th")]), "By 5 March. Yes, March 5th.");
    expect(points.some((p) => p.conflict)).toBe(false);
  });
  it("finds a feature that is both wanted and not wanted", async () => {
    const { points } = await analyse(
      fakeModel([
        raw({ subject: "Blog", requirement: "Blog", quote: "Add a blog" }),
        raw({ subject: "Blog", requirement: "Blog", quote: "no blog", excluded: true }),
      ]),
      "Add a blog. Actually no blog.",
    );
    expect(points[0]).toMatchObject({ status: "unclear", conflict: true });
    expect(points[0].evidence).toHaveLength(2);
  });
  it("uses conflicts reported by the second AI check, ignoring unknown ids", async () => {
    const { points } = await analyse(
      fakeModel(
        [raw({ subject: "English", requirement: "English only", quote: "only in English" }), raw({ subject: "Tamil", requirement: "Tamil version", quote: "Tamil version" })],
        { conflicts: [["p1", "p2", "p99"]] },
      ),
      "The site is only in English. Include a Tamil version.",
    );
    expect(points[0]).toMatchObject({ conflict: true, status: "unclear" });
    expect(points.some((p) => p.id === "p2")).toBe(false);
  });
});
