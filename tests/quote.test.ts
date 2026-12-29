import { describe, expect, it } from "vitest";
import { analyse } from "@/lib/pipeline";
import { findQuote } from "@/lib/text";
import { fakeModel, raw } from "./helpers";

const text = "Need a site for my bakery.\nIt’s on our new platform, with a  contact form.";
const cut = (q: string) => findQuote(text, q).map((r) => text.slice(r.start, r.end));

describe("quote check", () => {
  it("finds exact words and returns the client's own spelling", () => {
    expect(cut("my bakery")).toEqual(["my bakery"]);
    expect(cut("it's on our")).toEqual(["It’s on our"]);
    expect(cut("a contact form")).toEqual(["a  contact form"]);
  });
  it("rejects invented, joined, partial and empty quotes", () => {
    for (const q of ["online payments", "my bakery contact form", "form with", "latform", "plat", "", " ", '"']) {
      expect(cut(q), q).toEqual([]);
    }
  });
  it("works with Tamil text", () => {
    expect(findQuote("எனக்கு ஒரு இணையதளம் வேண்டும்", "ஒரு இணையதளம்")).toHaveLength(1);
  });
});

const point = async (p: Parameters<typeof raw>[0], verify?: Parameters<typeof fakeModel>[1], request = text) =>
  (await analyse(fakeModel([raw(p)], verify), request)).points.find((x) => x.id === "p1")!;

describe("nothing is Confirmed without proof", () => {
  const good = { subject: "Contact form", requirement: "Contact form", quote: "contact form" };
  it("confirms when both checks pass", async () => {
    expect(await point(good)).toMatchObject({ status: "confirmed", needsReview: false });
  });
  it("flags an invented quote, and does not call it missing", async () => {
    const p = await point({ requirement: "Online shop", quote: "sell cakes online" });
    expect(p).toMatchObject({ status: "unclear", needsReview: true, evidence: [] });
  });
  it.each(["no", "unsure"] as const)("flags a real quote when the meaning check says %s", async (supports) => {
    const p = await point(good, { verdicts: [{ id: "p1", supports }] });
    expect(p).toMatchObject({ status: "unclear", needsReview: true });
  });
  it("flags a point the checker skipped or answered twice differently", async () => {
    expect(await point(good, { verdicts: [] })).toMatchObject({ needsReview: true });
    const twice = [{ id: "p1", supports: "yes" as const }, { id: "p1", supports: "no" as const }];
    expect(await point(good, { verdicts: twice })).toMatchObject({ needsReview: true });
  });
  it("confirms nothing when the second check fails", async () => {
    const r = await analyse(fakeModel([raw(good)], new Error("down")), text);
    expect(r.warning).toBeTruthy();
    expect(r.points.some((p) => p.status === "confirmed")).toBe(false);
  });
  it("never raises the AI's own label", async () => {
    expect(await point({ ...good, status: "unclear" })).toMatchObject({ status: "unclear" });
  });
});
