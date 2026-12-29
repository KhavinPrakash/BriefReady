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
/** Tried in this order. The Lite models come first because they answer in seconds on the free tier. */
const FAST = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const BACKUP = process.env.GEMINI_FALLBACK_MODEL || "gemini-3.1-flash-lite";
const MODELS = [FAST, BACKUP, "gemini-3.8-flash", FAST, BACKUP]; // the fast ones get a second try
const TOTAL_MS = 40_000; // stay well under the 60 s limit of the route
const PATIENCE_MS = 6_000; // no answer by then: start the next model as well

/** Only the parts of Gemini's response that we read. */
const responseSchema = z.object({
  status: z.string(),
  steps: z.array(z.object({
    type: z.string(),
    content: z.array(z.object({ type: z.string(), text: z.string().optional() })).optional(),
  })),
});

class Busy extends Error {}

/** One request to one model. */
async function callModel(model: string, key: string, request: object, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(`${BASE}/v1beta/interactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
    signal,
    body: JSON.stringify({ model, ...request }),
  });
  if (!res.ok) {
    // Log the code only. Never the request text or the response body.
    console.error(`gemini ${model} http ${res.status}`);
    throw res.status === 429 || res.status === 503 ? new Busy() : new Error("http");
  }
  const body = responseSchema.parse(await res.json());
  if (body.status !== "completed") throw new Error("incomplete");
  const text = body.steps
    .filter((s) => s.type === "model_output")
    .flatMap((s) => s.content ?? [])
    .map((c) => c.text ?? "")
    .join("");
  return JSON.parse(text);
}

/** Returns an "ask" function whose calls share one time budget. */
export function createGemini(): AskModel {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new AiError("no_key", "The AI service is not set up yet: GEMINI_API_KEY is missing on the server.");
  const deadline = Date.now() + TOTAL_MS;

  return ({ system, data, schema }) => {
    const request = {
      store: false, // ask Google not to keep the interaction for later retrieval
      system_instruction: system,
      input: JSON.stringify(data),
      generation_config: { thinking_level: "low", max_output_tokens: 12000 },
      response_format: { type: "text", mime_type: "application/json", schema: jsonSchema(schema) },
    };
    // The next model starts when one fails or is slow. The first usable answer wins; the rest are cancelled.
    return new Promise((resolve, reject) => {
      const stop = new AbortController();
      let next = 0;
      let running = 0;
      let busy = false;
      let patience: ReturnType<typeof setTimeout>;
      const finish = (act: () => void) => {
        clearTimeout(patience);
        clearTimeout(limit);
        act();
        stop.abort();
      };
      const giveUp = () =>
        finish(() =>
          reject(
            busy
              ? new AiError("busy", "The free AI service is busy or has reached its limit. Your text is still here. Please try again in a minute.")
              : new AiError("failed", "The AI service did not give a usable answer. Your text is still here. Please try again."),
          ),
        );
      const limit = setTimeout(giveUp, Math.max(0, deadline - Date.now()));

      const startNext = () => {
        clearTimeout(patience);
        if (next >= MODELS.length) {
          if (!running) giveUp();
          return;
        }
        const model = MODELS[next++];
        running++;
        patience = setTimeout(startNext, PATIENCE_MS);
        callModel(model, key, request, stop.signal)
          .then((answer) => {
            const checked = schema.parse(answer);
            finish(() => resolve(checked));
          })
          .catch((e) => {
            running--;
            if (stop.signal.aborted) return;
            // The error message could quote the AI output, so log only its type.
            if (e instanceof Busy) busy = true;
            else console.error(`gemini ${model} ${e instanceof Error ? e.name : "error"}`);
            startNext();
          });
      };
      startNext();
    });
  };
}

function jsonSchema(schema: z.ZodType) {
  const { $schema: _, ...rest } = z.toJSONSchema(schema);
  return rest;
}
