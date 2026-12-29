import { expect, it } from "vitest";
import { chooseStatement, confirmPoint, editPoint, removePoint } from "@/lib/edits";
import { analyse } from "@/lib/pipeline";
import { fakeModel, raw } from "./helpers";

const text = "A modern shop site by 5 March. Ready on 20 March.";
const run = () =>
  analyse(
    fakeModel([
      raw({ category: "date", topic: "deadline", subject: "Deadline", requirement: "By 5 March", quote: "by 5 March" }),
      raw({ category: "date", topic: "deadline", subject: "Deadline", requirement: "Ready 20 March", quote: "20 March" }),
      raw({ subject: "Login", requirement: "Login", quote: "customers log in" }),
    ]),
    text,
  );

it("the user cannot confirm a point that has no quote, a vague word or a conflict", async () => {
  const { points } = await run();
  for (const p of points) expect(confirmPoint(p).status, p.id).not.toBe("confirmed");
});

it("an edit needs a real quote, then a separate confirm", async () => {
  const { points, sources } = await run();
  const login = points.find((p) => p.subject === "Login")!;
  expect(editPoint(login, sources, { requirement: "Shop", quote: "made up", excluded: false })).toBeNull();
  const edited = editPoint(login, sources, { requirement: "Shop site", quote: "shop site", excluded: false })!;
  expect(edited).toMatchObject({ status: "unclear", needsReview: true });
  expect(confirmPoint(edited)).toMatchObject({ status: "confirmed", confirmedByUser: true });
});

it("choosing a statement settles a conflict", async () => {
  const { points } = await run();
  expect(chooseStatement(points.find((p) => p.conflict)!, 1)).toMatchObject({ status: "confirmed", requirement: "Ready 20 March", conflict: false });
});

it("removing a point shows its topic as Missing; removing that dismisses it", async () => {
  const { points } = await run();
  const id = points.find((p) => p.topic === "deadline")!.id;
  const once = removePoint(points, id, []);
  expect(once.points.find((p) => p.topic === "deadline")?.status).toBe("missing");
  const twice = removePoint(once.points, "missing-deadline", once.dismissed);
  expect(twice.points.some((p) => p.topic === "deadline")).toBe(false);
});
