import { expect, it } from "vitest";
import { secondsToWait } from "@/lib/rateLimit";

it("allows 8 requests a minute for each address", () => {
  for (let i = 0; i < 8; i++) expect(secondsToWait("a", 1000)).toBe(0);
  expect(secondsToWait("a", 31_000)).toBe(30);
  expect(secondsToWait("b", 31_000)).toBe(0);
  expect(secondsToWait("a", 61_001)).toBe(0);
});
