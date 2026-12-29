import "server-only";
import type { z } from "zod";
import { AiError, createGemini } from "./gemini";
import type { AskModel } from "./pipeline";
import { secondsToWait } from "./rateLimit";
import type { AnalysisResult } from "./types";

const MAX_BODY = 400_000;

const fail = (status: number, error: string, headers?: HeadersInit) => Response.json({ error }, { status, headers });

/** The steps both routes share: rate limit, validate, run, and turn errors into clear messages. */
export async function handle<T>(
  req: Request, schema: z.ZodType<T>, run: (ask: AskModel, body: T) => Promise<AnalysisResult>,
): Promise<Response> {
  const address = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const wait = secondsToWait(address);
  if (wait) return fail(429, `Too many requests. Please try again in ${wait} seconds.`, { "Retry-After": String(wait) });

  let body: T;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY) return fail(413, "That is too much text.");
    body = schema.parse(JSON.parse(text));
  } catch {
    return fail(400, "Please enter some text within the length limit.");
  }
  try {
    return Response.json(await run(createGemini(), body), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof AiError) return fail(e.code === "failed" ? 502 : 503, e.message);
    console.error(`route ${e instanceof Error ? e.name : "error"}`); // type only, never the text
    return fail(500, "Something went wrong on our side. Your text is still here. Please try again.");
  }
}
