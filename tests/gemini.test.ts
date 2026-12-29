import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { createGemini } from "@/lib/gemini";

const schema = z.object({ from: z.string() });
const answer = (from: string, body = JSON.stringify({ from })) =>
  Response.json({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: body }] }] });
const ask = () => createGemini()({ system: "s", data: {}, schema });

/** Each model gets its own behaviour. Returns the models called, in order. */
function models(act: (model: string, signal: AbortSignal) => Promise<Response>) {
  const called: string[] = [];
  vi.stubGlobal("fetch", (_: string, init: RequestInit) => {
    const { model } = JSON.parse(String(init.body));
    called.push(model);
    return act(model, init.signal!);
  });
  return called;
}
const hang = (signal: AbortSignal) => new Promise<Response>((_, no) => signal.addEventListener("abort", () => no(new Error("aborted"))));

beforeEach(() => { vi.useFakeTimers(); vi.stubEnv("GEMINI_API_KEY", "test"); vi.spyOn(console, "error").mockImplementation(() => {}); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks(); });

it("uses one model when it answers", async () => {
  const called = models(async (m) => answer(m));
  await ask();
  expect(called).toEqual(["gemini-3.5-flash-lite"]);
});

it("moves on at once when a model is busy or returns broken output", async () => {
  models(async (m) => (m.includes("3.5") ? new Response("{}", { status: 503 }) : m.includes("3.1") ? answer(m, "not json") : answer(m)));
  expect(await ask()).toEqual({ from: "gemini-3.8-flash" });
});

it("starts a second model after 6 seconds and cancels the slow one", async () => {
  let cancelled = false;
  models((m, signal) => {
    if (!m.includes("3.5")) return Promise.resolve(answer(m));
    signal.addEventListener("abort", () => (cancelled = true));
    return hang(signal);
  });
  const result = ask();
  await vi.advanceTimersByTimeAsync(6_000);
  expect(await result).toEqual({ from: "gemini-3.1-flash-lite" });
  expect(cancelled).toBe(true);
});

it("tries the fast model again when every model hangs at first", async () => {
  const called = models((m, signal) => (called.length <= 3 ? hang(signal) : Promise.resolve(answer(m))));
  const result = ask();
  await vi.advanceTimersByTimeAsync(18_000);
  expect(await result).toEqual({ from: "gemini-3.5-flash-lite" });
});

it("gives up with a clear message, never hanging", async () => {
  models(async () => new Response("{}", { status: 429 }));
  await expect(ask()).rejects.toMatchObject({ code: "busy" });
  models((_, signal) => hang(signal));
  const stuck = expect(ask()).rejects.toMatchObject({ code: "failed" });
  await vi.advanceTimersByTimeAsync(40_000);
  await stuck;
});
