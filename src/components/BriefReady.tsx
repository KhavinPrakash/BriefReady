"use client";
import { useEffect, useRef, useState } from "react";
import { removePoint } from "@/lib/edits";
import { NO_QUESTION_EDITS, type QuestionEdits } from "@/lib/ranking";
import { MAX_INPUT, MAX_REPLIES, type AnalysisResult, type Point, type Topic } from "@/lib/types";
import { BriefEditor, type BriefEdits } from "./BriefEditor";
import { Badge, PointCard } from "./PointCard";
import { Questions } from "./Questions";
import { SourcePanel } from "./SourcePanel";

const SAMPLE = `Hi! Need a simple site for my bakery with a menu and contact form, ASAP. No online payments please. It should be live by 5 March. My sister will take the photos.

Oh, and please have it ready on 20 March for our anniversary.`;

const GROUPS: { status: Point["status"]; title: string }[] = [
  { status: "confirmed", title: "Confirmed" },
  { status: "unclear", title: "Unclear" },
  { status: "missing", title: "Missing" },
];

/** Calls our own server. Always resolves, so the caller never loses the user's text. */
async function post(path: string, body: unknown): Promise<{ data?: AnalysisResult; error?: string }> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = await res.json();
    return res.ok ? { data: json } : { error: json.error };
  } catch {
    return { error: "Could not reach the server. Your text is still here. Check your connection and try again." };
  }
}

export function BriefReady() {
  const [text, setText] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState<"analyse" | "reply" | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [dismissed, setDismissed] = useState<Topic[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [questionEdits, setQuestionEdits] = useState<QuestionEdits>(NO_QUESTION_EDITS);
  const [briefEdits, setBriefEdits] = useState<BriefEdits>({});
  const top = useRef<HTMLHeadingElement>(null);

  // After new results arrive, move to the top of them.
  useEffect(() => {
    if (!result) return;
    window.scrollTo({ top: 0 });
    top.current?.focus({ preventScroll: true });
  }, [result?.sources.length, result === null]);

  async function run(kind: "analyse" | "reply") {
    setBusy(kind);
    setError("");
    const { data, error } =
      kind === "analyse"
        ? await post("/api/analyse", { text })
        : await post("/api/reply", { sources: result!.sources, points: result!.points, reply });
    setBusy(null);
    if (!data) return setError(error || "Something went wrong. Your text is still here. Please try again.");

    setActiveId(null);
    if (kind === "analyse") {
      setDismissed([]);
      setQuestionEdits(NO_QUESTION_EDITS);
      setBriefEdits({});
      setResult(data);
    } else {
      setReply("");
      // Old wording no longer fits a question whose point changed.
      const kept = Object.entries(questionEdits.text).filter(([id]) => !data.points.find((p) => p.id === id)?.change);
      setQuestionEdits({ ...questionEdits, text: Object.fromEntries(kept) });
      setResult({ ...data, points: data.points.filter((p) => !(p.status === "missing" && dismissed.includes(p.topic))) });
    }
  }

  const setPoints = (points: Point[]) => setResult({ ...result!, points });

  return (
    <div className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
      <header className="flex min-h-16 flex-wrap items-center justify-between gap-x-6 border-b border-line py-3">
        <p className="font-serif text-xl font-bold">BriefReady</p>
        {result ? (
          <button type="button" className="btn-line" disabled={!!busy} onClick={() => { setResult(null); setError(""); }}>
            Change or start a new request
          </button>
        ) : (
          <p className="font-serif text-soft italic">No proof, no “Confirmed”.</p>
        )}
      </header>

      {!result ? (
        <main className="mx-auto max-w-3xl pt-10 sm:pt-14">
          <h1 className="font-serif text-3xl leading-tight font-bold text-balance sm:text-5xl">
            See what your client actually said, and what they didn’t.
          </h1>
          <p className="mt-4 text-lg text-soft">
            Paste a project request. You get an editable brief where every Confirmed point shows the client’s own words, and
            the questions to send back.
          </p>
          <form className="mt-8" onSubmit={(e) => { e.preventDefault(); run("analyse"); }}>
            <label htmlFor="request" className="font-semibold">Client’s request</label>
            <textarea
              id="request"
              className="field mt-1 min-h-48 font-serif text-lg"
              placeholder="Paste the message as it arrived, from chat or email"
              maxLength={MAX_INPUT}
              value={text}
              readOnly={!!busy}
              aria-describedby="privacy"
              onChange={(e) => setText(e.target.value)}
            />
            <Counter length={text.length} />
            <Privacy id="privacy" />
            <ErrorNote message={error} />
            <div className="mt-4 flex gap-3">
              <button className="btn-main flex-1 sm:flex-none sm:px-8" disabled={!!busy || !text.trim()}>
                {busy ? "Analysing…" : error ? "Try again" : "Analyse"}
              </button>
              <button type="button" className="btn-line flex-1 sm:flex-none" disabled={!!busy} onClick={() => { setText(SAMPLE); setError(""); }}>
                Try a sample
              </button>
            </div>
            <Progress busy={!!busy} />
          </form>
        </main>
      ) : (
        <main className="gap-10 pt-6 lg:grid lg:grid-cols-[5fr_7fr] lg:items-start">
          <SourcePanel sources={result.sources} active={result.points.find((p) => p.id === activeId)?.evidence ?? NONE} />
          <div className="min-w-0 pt-6 lg:pt-0">
            <h1 ref={top} tabIndex={-1} className="font-serif text-3xl font-bold outline-none">What the client said</h1>
            <p className="mt-3 flex flex-wrap gap-2">
              {GROUPS.map((g) => (
                <Badge key={g.status} status={g.status}>
                  {result.points.filter((p) => p.status === g.status).length} {g.title}
                </Badge>
              ))}
            </p>
            <nav className="mt-2 flex flex-wrap gap-x-5" aria-label="Sections">
              <a className="link" href="#questions">Questions for the client</a>
              <a className="link" href="#brief">Draft brief</a>
              <a className="link" href="#reply">Add the client’s reply</a>
            </nav>
            {result.warning && <p role="alert" className="mt-4 bg-warn-bg p-3 font-semibold text-warn">{result.warning}</p>}
            {result.sources.length > 1 && <Changes points={result.points} onShow={setActiveId} />}

            {GROUPS.map((g) => {
              const points = result.points.filter((p) => p.status === g.status);
              return (
                <section key={g.status} className="mt-8">
                  <h2 className="font-serif text-2xl font-bold">{g.title}</h2>
                  {!points.length && <p className="mt-2 text-soft">Nothing here.</p>}
                  <ul>
                    {points.map((p) => (
                      <PointCard
                        key={p.id}
                        point={p}
                        sources={result.sources}
                        active={p.id === activeId}
                        onTrace={() => setActiveId(p.id === activeId ? null : p.id)}
                        onChange={(next) => setPoints(result.points.map((o) => (o.id === p.id ? next : o)))}
                        onRemove={() => {
                          const next = removePoint(result.points, p.id, dismissed);
                          setDismissed(next.dismissed);
                          setPoints(next.points);
                        }}
                      />
                    ))}
                  </ul>
                </section>
              );
            })}

            <Questions points={result.points} edits={questionEdits} setEdits={setQuestionEdits} />
            <BriefEditor points={result.points} edits={briefEdits} setEdits={setBriefEdits} />

            <section id="reply" className="scroll-mt-[32vh] pt-12 lg:scroll-mt-6">
              <h2 className="font-serif text-2xl font-bold">Got a reply?</h2>
              {result.sources.length >= MAX_REPLIES + 1 ? (
                <p className="mt-2 text-soft">You have added the most replies this version can handle ({MAX_REPLIES}).</p>
              ) : (
                <form className="mt-2" onSubmit={(e) => { e.preventDefault(); run("reply"); }}>
                  <label htmlFor="reply-text" className="text-soft">Paste the client’s answer to update the points and see what changed.</label>
                  <textarea id="reply-text" className="field mt-2 min-h-28" maxLength={MAX_INPUT} value={reply} readOnly={!!busy} onChange={(e) => setReply(e.target.value)} />
                  <Counter length={reply.length} />
                  <Privacy />
                  <ErrorNote message={error} />
                  <button className="btn-main mt-4" disabled={!!busy || !reply.trim()}>{busy ? "Updating…" : error ? "Try again" : "Update the brief"}</button>
                  <Progress busy={!!busy} />
                </form>
              )}
            </section>
          </div>
        </main>
      )}
    </div>
  );
}

const NONE: never[] = [];

function Changes({ points, onShow }: { points: Point[]; onShow: (id: string) => void }) {
  const changed = points.filter((p) => p.change);
  return (
    <section className="mt-5 border-2 border-ink p-4" aria-label="What changed">
      <h2 className="font-semibold">{changed.length ? `The reply changed ${changed.length} ${changed.length === 1 ? "point" : "points"}` : "The reply did not change any points"}</h2>
      <ul className="mt-2 space-y-2">
        {changed.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center gap-2">
            <button type="button" className="link text-base" onClick={() => onShow(p.id)}>{p.subject}</button>
            {p.change!.kind === "added" ? <span className="text-sm">New</span> : <Badge status={p.change!.beforeStatus!} />}
            <span aria-hidden>→</span><span className="sr-only">is now</span>
            <Badge status={p.status} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Counter({ length }: { length: number }) {
  return (
    <p className={`text-right text-sm ${length >= MAX_INPUT ? "font-semibold text-gap" : "text-soft"}`}>
      {length.toLocaleString("en-IN")} of {MAX_INPUT.toLocaleString("en-IN")} characters{length >= MAX_INPUT && ". Limit reached; longer text is cut off."}
    </p>
  );
}

function Privacy({ id }: { id?: string }) {
  return (
    <p id={id} className="mt-2 text-sm text-soft">
      <strong className="text-ink">Remove names, contact details and anything confidential first.</strong> The text is sent to
      Google’s Gemini AI. On its free tier, Google may use it to improve its products and people may review it. BriefReady does
      not save it.
    </p>
  );
}

function ErrorNote({ message }: { message: string }) {
  return message ? <p role="alert" className="mt-4 bg-gap-bg p-3 font-semibold text-gap">{message}</p> : null;
}

function Progress({ busy }: { busy: boolean }) {
  return (
    <p role="status" className="mt-3 min-h-6 text-soft">
      {busy && "Finding points, then checking each one against the client’s words. This can take up to a minute."}
    </p>
  );
}
