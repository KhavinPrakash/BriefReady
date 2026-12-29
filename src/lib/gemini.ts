import "server-only";
import { z } from "zod";
import type { AskModel } from "./pipeline";

/** An error with a message that is safe to show on screen. */
export class AiError extends Error {
  constructor(public code: "no_key" | "busy" | "failed", message: string) {
    super(message);
  }
}

const BASE = process.env.GEMINI_BASE_URL || "https://generativelanguage.googleapis.com";
const MODELS = [
  process.env.GEMINI_MODEL || "gemini-3.8-flash",
  // Used when the first model is busy or out of free quota.
  process.env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite",
];
const TOTAL_MS = 52_000; // stay under the 60 s limit of the route
const PER_CALL_MS = 22_000;

/** Only the parts of Gemini's response that we read. */
const responseSchema = z.object({
  status: z.string(),
  steps: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
});

/** Returns an "ask" function whose calls share one time budget. */
export function createGemini(): AskModel {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiError("no_key", "The AI service is not set up yet: GEMINI_API_KEY is missing on the server.");
  const deadline = Date.now() + TOTAL_MS;

  return async ({ system, data, schema }) => {
    let busy = false;
    for (const model of MODELS) {
      const time = Math.min(PER_CALL_MS, deadline - Date.now());
      if (time < 2000) break;
      try {
        const res = await fetch(`${BASE}/v1beta/interactions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
          signal: AbortSignal.timeout(time),
          body: JSON.stringify({
            model,
            store: false, // ask Google not to keep the interaction for later retrieval
            system_instruction: system,
            input: JSON.stringify(data),
            generation_config: { thinking_level: "low", max_output_tokens: 12000 },
            response_format: { type: "text", mime_type: "application/json", schema: jsonSchema(schema) },
          }),
        });
        if (!res.ok) {
          // Log the code only. Never the request text or the response body.
          console.error(`gemini ${model} http ${res.status}`);
          busy = res.status === 429 || res.status === 503;
          continue;
        }
        const body = responseSchema.parse(await res.json());
        if (body.status !== "completed") throw new Error(`status ${body.status}`);
        const text = body.steps
          .filter((s) => s.type === "model_output")
          .flatMap((s) => s.content ?? [])
          .map((c) => c.text ?? "")
          .join("");
        return schema.parse(JSON.parse(text));
      } catch (e) {
        busy = false;
        // The error message could quote the AI output, so log only its type.
        console.error(`gemini ${model} ${e instanceof Error ? e.name : "error"}`);
      }
    }
    throw busy
      ? new AiError("busy", "The free AI service is busy or has reached its limit. Your text is still here. Please try again in a minute.")
      : new AiError("failed", "The AI service did not give a usable answer. Your text is still here. Please try again.");
  };
}

function jsonSchema(schema: z.ZodType) {
  const { $schema: _, ...rest } = z.toJSONSchema(schema);
  return rest;
}
