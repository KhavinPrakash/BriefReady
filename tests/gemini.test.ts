import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { z } from "zod";
import { cleanKey, createGemini, describeError } from "@/lib/gemini";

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

it("tidies a badly pasted key", () => {
  for (const pasted of ["AQ.k-1", " AQ.k-1\n", '"AQ.k-1"', "GEMINI_API_KEY=AQ.k-1", 'GEMINI_API_KEY="AQ.k-1"']) expect(cleanKey(pasted)).toBe("AQ.k-1");
  expect(cleanKey(undefined)).toBe("");
});

it("stops at once and names the problem when Google rejects the key", async () => {
  const body = { error: { code: 400, status: "INVALID_ARGUMENT", message: "API key not valid.", details: [{ reason: "API_KEY_INVALID" }] } };
  const called = models(async () => Response.json(body, { status: 400 }));
  await expect(ask()).rejects.toMatchObject({ code: "bad_key" });
  expect(called).toHaveLength(1);
});

it("still tries the next model after any other 400", async () => {
  models(async (m) => (m.includes("3.5") ? Response.json({ error: { message: "Bad schema" } }, { status: 400 }) : answer(m)));
  expect(await ask()).toEqual({ from: "gemini-3.1-flash-lite" });
});

it("logs Google's reason but never the key or quoted request text", () => {
  const body = JSON.stringify([{ error: { code: 400, status: "INVALID_ARGUMENT", message: 'Bad value "my secret bakery" for key SECRET', details: [{ fieldViolations: [{ field: "response_format.schema" }] }] } }]);
  const { log } = describeError(body, "SECRET");
  expect(log).toContain("status=INVALID_ARGUMENT");
  expect(log).toContain("fields=response_format.schema");
  expect(log).not.toMatch(/bakery|SECRET/);
  expect(describeError("<html>my text</html>", "SECRET").log).not.toContain("my text");
});

it("gives up with a clear message, never hanging", async () => {
  models(async () => new Response("{}", { status: 429 }));
  await expect(ask()).rejects.toMatchObject({ code: "busy" });
  models((_, signal) => hang(signal));
  const stuck = expect(ask()).rejects.toMatchObject({ code: "failed" });
  await vi.advanceTimersByTimeAsync(40_000);
  await stuck;
});
