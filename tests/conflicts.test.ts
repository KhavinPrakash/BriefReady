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
