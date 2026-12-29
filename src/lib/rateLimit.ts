/**
 * Basic rate limit held in memory: LIMIT requests per WINDOW for each address.
 * Each server instance has its own count, so this slows abuse but is not a hard cap.
 */
const LIMIT = 20; // judges on one network share an address
const WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

/** Returns 0 if allowed, otherwise the seconds to wait. */
export function secondsToWait(address: string, now = Date.now()): number {
  if (hits.size > 5000) for (const [k, t] of hits) if (now - t[t.length - 1] > WINDOW_MS) hits.delete(k);
  const recent = (hits.get(address) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= LIMIT) return Math.ceil((recent[0] + WINDOW_MS - now) / 1000);
  hits.set(address, [...recent, now]);
  return 0;
}
