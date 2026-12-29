import "server-only";
import { z } from "zod";
import type { AskModel } from "./pipeline";

/** An error with a message that is safe to show on screen. */
export class AiError extends Error {
  constructor(public code: "no_key" | "bad_key" | "region" | "busy" | "failed", message: string) {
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

/** Tidies common paste mistakes: spaces, quotes, or the whole "GEMINI_API_KEY=..." line. */
export function cleanKey(value: string | undefined): string {
  return (value ?? "").trim().replace(/^GEMINI_API_KEY\s*=\s*/, "").replace(/^(["'])(.*)\1$/, "$2").trim();
}

const text = z.string().optional().catch(undefined);
const errorSchema = z.object({
  code: z.union([z.string(), z.number()]).optional().catch(undefined),
  status: text,
  message: text,
  details: z.array(z.object({
    reason: text,
    fieldViolations: z.array(z.object({ field: text })).optional().catch(undefined),
  })).optional().catch(undefined),
});

/**
 * Reads Google's error and keeps only the parts that are safe to log. Quoted text in the message is
 * hidden because Google may repeat part of the request there, and the key is always removed.
 */
export function describeError(body: string, key: string) {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return { log: "unreadable error body", reason: "", message: "" };
  }
  const outer = Array.isArray(raw) ? raw[0] : raw;
  const e = errorSchema.safeParse((outer as { error?: unknown } | null)?.error).data;
  if (!e) return { log: "no error details", reason: "", message: "" };
  const message = (e.message ?? "")
    .replaceAll(key, "[key]")
    .replace(/"[^"]*"|'[^']*'|`[^`]*`/g, "[hidden]")
    .replace(/\s+/g, " ")
    .slice(0, 300);
  const reason = e.details?.find((d) => d.reason)?.reason ?? "";
  const fields = e.details?.flatMap((d) => d.fieldViolations?.map((f) => f.field) ?? []).filter(Boolean).join(",");
  const log = [`code=${e.code ?? ""}`, `status=${e.status ?? ""}`, `reason=${reason}`, fields && `fields=${fields}`, `message=${message}`]
    .filter(Boolean).join(" ").replaceAll(key, "[key]");
  return { log, reason, message };
}

/** One request to one model. */
async function callModel(model: string, key: string, request: object, signal: AbortSignal): Promise<unknown> {
  const res = await fetch(`${BASE}/v1beta/interactions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": key, "Api-Revision": "2026-05-20" },
    signal,
    body: JSON.stringify({ model, ...request }),
  });
  if (!res.ok) {
    const { log, reason, message } = describeError(await res.text().catch(() => ""), key);
    console.error(`gemini ${model} http ${res.status} ${log}`);
    // These fail the same way for every model, so stop here and say what is wrong.
    if (res.status === 401 || reason === "API_KEY_INVALID") {
      throw new AiError("bad_key", "The AI service rejected this site’s API key. The site owner needs to check GEMINI_API_KEY on the server. Your text is still here.");
    }
    if (/location is not supported/i.test(message)) {
      throw new AiError("region", "The AI service does not work from this server’s location. Your text is still here.");
    }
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
  const key = cleanKey(process.env.GEMINI_API_KEY);
  if (!key) throw new AiError("no_key", "The AI service is not set up yet: GEMINI_API_KEY is missing on the server.");
  // Spaces or line breaks inside a key cannot be sent in a header.
  if (!/^[\x21-\x7e]+$/.test(key)) throw new AiError("bad_key", "GEMINI_API_KEY on the server contains spaces or line breaks. Paste it again.");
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
            if (e instanceof AiError) return finish(() => reject(e));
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
