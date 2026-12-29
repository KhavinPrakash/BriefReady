"use client";
import { useState } from "react";
import { chooseStatement, confirmPoint, editPoint, whyNotConfirm } from "@/lib/edits";
import type { Point, Source } from "@/lib/types";

const LOOK = {
  confirmed: { label: "Confirmed", badge: "bg-ok-bg text-ok" },
  unclear: { label: "Unclear", badge: "bg-warn-bg text-warn" },
  missing: { label: "Missing", badge: "bg-gap-bg text-gap" },
};

export function Badge({ status, children }: { status: Point["status"]; children?: React.ReactNode }) {
  return (
    <span className={`inline-block rounded px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${LOOK[status].badge}`}>
      {children ?? LOOK[status].label}
    </span>
  );
}

interface Props {
  point: Point;
  sources: Source[];
  active: boolean;
  onTrace: () => void;
  onChange: (p: Point) => void;
  onRemove: () => void;
}

export function PointCard({ point: p, sources, active, onTrace, onChange, onRemove }: Props) {
  const [editing, setEditing] = useState(false);
  const canTrace = p.evidence.length > 0;
  const blocked = whyNotConfirm(p);
  const title = p.status === "missing" ? p.subject : p.excluded && !p.conflict ? `Not wanted: ${p.requirement}` : p.requirement;

  return (
    <li data-point={p.id} className={`border-b border-line py-4 ${active ? "-mx-3 bg-cream px-3" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge status={p.status} />
        {p.needsReview && <span className="rounded border border-warn px-2 py-px text-sm font-semibold text-warn">Needs review</span>}
        {p.conflict && <span className="rounded border border-warn px-2 py-px text-sm font-semibold text-warn">Conflict</span>}
        {p.change && <span className="rounded bg-ink px-2 py-0.5 text-sm font-semibold text-white">{p.change.kind === "added" ? "New" : "Changed"}</span>}
        <span className="text-sm text-soft">{p.category[0].toUpperCase() + p.category.slice(1)}</span>
      </div>

      {editing ? (
        <EditForm point={p} sources={sources} onCancel={() => setEditing(false)} onSave={(next) => { onChange(next); setEditing(false); }} />
      ) : (
        <>
          <button
            type="button"
            onClick={onTrace}
            disabled={!canTrace}
            aria-pressed={canTrace ? active : undefined}
            className="mt-2 block w-full text-left enabled:cursor-pointer"
          >
            <span className="block text-lg font-semibold break-words">{title}</span>
            {p.evidence.map((e) => (
              <span key={`${e.sourceId}-${e.start}`} className="mt-1 block font-serif text-[1.05rem] break-words italic">
                “{e.quote}”{e.sourceId !== "request" && <span className="font-sans text-sm text-soft not-italic"> from the reply</span>}
              </span>
            ))}
            <span className="mt-1 block text-sm text-soft">
              {p.reason}
              {canTrace && <span className="font-semibold text-ink"> {active ? "Shown in the text." : "Show in the text"}</span>}
            </span>
          </button>
          {p.change?.kind === "updated" && (
            <p className="mt-2 text-sm">
              Before: {p.change.beforeStatus && <Badge status={p.change.beforeStatus} />} {p.change.before}
            </p>
          )}
          <div className="mt-1 flex flex-wrap gap-x-5">
            {p.conflict && p.evidence.map((e, i) => (
              <button key={i} type="button" className="link" onClick={() => onChange(chooseStatement(p, i))}>Use “{e.quote}”</button>
            ))}
            {p.status === "unclear" && !blocked && (
              <button type="button" className="link" onClick={() => onChange(confirmPoint(p))}>I checked this: confirm</button>
            )}
            <button type="button" className="link" onClick={() => setEditing(true)}>{p.status === "missing" ? "It is in the text" : "Edit"}</button>
            <button type="button" className="link" onClick={onRemove} aria-label={`Remove ${title}`}>{p.status === "missing" ? "Not needed" : "Remove"}</button>
          </div>
        </>
      )}
    </li>
  );
}

function EditForm({ point, sources, onSave, onCancel }: { point: Point; sources: Source[]; onSave: (p: Point) => void; onCancel: () => void }) {
  const [requirement, setRequirement] = useState(point.status === "missing" ? "" : point.requirement);
  const [quote, setQuote] = useState(point.evidence[0]?.quote ?? "");
  const [excluded, setExcluded] = useState(point.excluded);
  const [error, setError] = useState("");

  function save(e: React.FormEvent) {
    e.preventDefault();
    if (!requirement.trim()) return setError("Write what the client asked for.");
    const next = editPoint(point, sources, { requirement, quote, excluded });
    if (next) onSave(next);
    else setError("Those words are not in the client’s text. Copy them exactly.");
  }

  return (
    <form onSubmit={save} className="mt-3 space-y-3">
      <label className="block text-sm font-semibold">
        {point.subject}
        <input autoFocus className="field mt-1 font-normal" maxLength={500} value={requirement} onChange={(e) => setRequirement(e.target.value)} />
      </label>
      <label className="block text-sm font-semibold">
        The client’s exact words
        <input className="field mt-1 font-normal" maxLength={1000} value={quote} onChange={(e) => setQuote(e.target.value)} />
      </label>
      <label className="flex min-h-9 items-center gap-2 text-sm">
        <input type="checkbox" className="size-4" checked={excluded} onChange={(e) => setExcluded(e.target.checked)} />
        The client does not want this
      </label>
      {error && <p role="alert" className="text-sm font-semibold text-gap">{error}</p>}
      <div className="flex gap-2">
        <button className="btn-main">Save</button>
        <button type="button" className="btn-line" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}
