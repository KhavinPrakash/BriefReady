/**
 * A pretend Gemini server for testing the app without a key. It is NOT AI: it returns
 * fixed answers for known sample texts. Never used by the deployed app.
 *   node tests/fake-gemini.mjs
 *   GEMINI_BASE_URL=http://localhost:4010 GEMINI_API_KEY=test npm run dev
 */
import http from "node:http";

const p = (category, topic, subject, requirement, quote, over = {}) => ({
  category, topic, subject, requirement, quote, status: "confirmed", excluded: false,
  question: "", impact: { scope: 2, cost: 2, deadline: 1 }, ...over,
});

const REQUEST = [
  p("deliverable", "deliverable", "Website", "Website for a bakery", "site for my bakery"),
  p("feature", "feature", "Menu", "Menu page", "a menu"),
  p("feature", "feature", "Contact form", "Contact form", "contact form"),
  p("feature", "feature", "Online payments", "Online payments", "No online payments", { excluded: true }),
  p("date", "deadline", "Deadline", "Live by 5 March", "live by 5 March"),
  p("date", "deadline", "Deadline", "Ready by 20 March", "ready on 20 March"),
  p("feature", "feature", "Customer login", "Customer login", "customers can log in"), // invented quote
  p("responsibility", "content", "Photos", "Client's sister takes the photos", "My sister will take the photos"),
];
const REPLY = [
  { ...p("date", "deadline", "Deadline", "Live by 5 March", "5 March is right"), relation: "answers", target: "Deadline" },
  { ...p("constraint", "budget", "Budget", "Budget is 25,000 rupees", "25,000 rupees"), relation: "answers", target: "" },
  { ...p("feature", "feature", "Contact form", "Contact form", "drop the contact form", { excluded: true }), relation: "contradicts", target: "Contact form" },
];

http.createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const call = JSON.parse(body);
  const data = JSON.parse(call.input);
  const all = JSON.stringify(data);
  if (all.includes("FAIL-BUSY")) return res.writeHead(429).end("{}");
  if (all.includes("FAIL-BAD")) return send(res, "not json");
  if (all.includes("FAIL-FIRST") && call.model.includes("3.5")) return res.writeHead(503).end("{}");
  await new Promise((r) => setTimeout(r, 400));
  if (data.claims) {
    if (all.includes("FAIL-VERIFY")) return res.writeHead(500).end("{}");
    return send(res, { verdicts: data.claims.map((c) => ({ id: c.id, supports: "yes" })), conflicts: [] });
  }
  if (data.reply) {
    return send(res, { points: REPLY.map(({ target, ...x }) => ({ ...x, targetId: data.existingPoints.find((e) => e.subject === target)?.id ?? "" })) });
  }
  send(res, { points: REQUEST });
}).listen(4010, () => console.log("fake gemini on 4010"));

function send(res, value) {
  res.writeHead(200, { "Content-Type": "application/json" });
  const text = typeof value === "string" ? value : JSON.stringify(value);
  res.end(JSON.stringify({ status: "completed", steps: [{ type: "thought" }, { type: "model_output", content: [{ type: "text", text }] }] }));
}
