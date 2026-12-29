import { describe, expect, it } from "vitest";
import { briefToText, buildBrief } from "@/lib/brief";
import { isNegated } from "@/lib/negation";
import { analyse } from "@/lib/pipeline";
import { findQuote } from "@/lib/text";
import { fakeModel, raw } from "./helpers";

const neg = (claim: string, text: string, quote: string) => isNegated(claim, text, findQuote(text, quote)[0]);

describe("negation rule", () => {
  it.each([
    ["Online payments", "No online payments please.", "online payments"],
    ["Payments", "We don’t need payments.", "payments"],
    ["Login", "Login is not needed.", "Login"],
    ["Blog", "A site without a blog.", "blog"],
    ["Login", "No payments or login.", "login"],
    ["Contact form", "Please drop the contact form.", "contact form"],
    ["Blog", "A gallery instead of a blog.", "blog"],
  ])("sees that %s is ruled out in: %s", (claim, text, quote) => expect(neg(claim, text, quote)).toBe(true));

  it.each([
    ["Contact form", "No payments, just a contact form.", "contact form"],
    ["Menu page", "I want a menu page but no blog.", "menu page"],
    ["Five pages", "No more than five pages.", "five pages"],
    ["Gallery", "Don't forget the gallery.", "gallery"],
    ["Menu", "No payments. Add a menu.", "menu"],
    ["Menu", "A drop-down menu.", "menu"],
    ["Gallery", "A gallery instead of a blog.", "gallery"],
  ])("does not rule out %s in: %s", (claim, text, quote) => expect(neg(claim, text, quote)).toBe(false));
});

describe("exclusions in the results", () => {
  const text = "A website with a menu. No online payments.";
  const menu = raw({ subject: "Menu", requirement: "Menu", quote: "menu" });

  it("records an exclusion and keeps it out of features and the checklist", async () => {
    const pay = raw({ subject: "Online payments", requirement: "Online payments", quote: "No online payments", excluded: true });
    const { points } = await analyse(fakeModel([menu, pay]), text);
    expect(points[1]).toMatchObject({ status: "confirmed", excluded: true });
    const by = Object.fromEntries(buildBrief(points).map((s) => [s.key, s.text]));
    expect(by.excluded).toContain("Online payments");
    expect(by.features + by.checklist).not.toMatch(/payment/i);
    expect(by.checklist).toBe("[ ] Menu");
  });

  it("never shows a double negative", async () => {
    const pay = raw({ subject: "no online payments", requirement: "Online payments are not needed", quote: "No online payments", excluded: true });
    const { points } = await analyse(fakeModel([pay]), text);
    expect(points[0]).toMatchObject({ status: "confirmed", excluded: true, requirement: "Online payments" });
  });

  it("catches an AI that drops the 'no', even if the second check agrees with it", async () => {
    const wrong = raw({ subject: "Online payments", requirement: "Online payments", quote: "online payments" });
    const { points } = await analyse(fakeModel([wrong]), text);
    expect(points[0]).toMatchObject({ status: "unclear", needsReview: true, excluded: true });
    expect(briefToText(buildBrief(points))).not.toMatch(/payment/i);
  });

  it("does not accept an exclusion the client never stated", async () => {
    const { points } = await analyse(fakeModel([{ ...menu, excluded: true }]), text);
    expect(points[0]).toMatchObject({ status: "unclear", needsReview: true });
  });
});
