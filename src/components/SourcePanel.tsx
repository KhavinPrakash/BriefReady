"use client";
import { useEffect, useRef } from "react";
import type { Evidence, Source } from "@/lib/types";

/** Splits the text so that the active quotes can be highlighted. The text itself never changes. */
function Highlighted({ source, active }: { source: Source; active: Evidence[] }) {
  const ranges = active.filter((e) => e.sourceId === source.id).sort((a, b) => a.start - b.start);
  const parts: React.ReactNode[] = [];
  let at = 0;
  for (const r of ranges) {
    if (r.end <= at) continue;
    const start = Math.max(r.start, at);
    parts.push(source.text.slice(at, start), <mark key={start}>{source.text.slice(start, r.end)}</mark>);
    at = r.end;
  }
  parts.push(source.text.slice(at));
  return <>{parts}</>;
}

export function SourcePanel({ sources, active }: { sources: Source[]; active: Evidence[] }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const mark = box.current?.querySelector("mark");
    if (mark && box.current) box.current.scrollTop = mark.offsetTop - box.current.clientHeight / 3;
  }, [active]);

  return (
    <div
      ref={box}
      tabIndex={0}
      role="region"
      aria-label="What the client wrote"
      className="sticky top-0 z-10 max-h-[30vh] overflow-y-auto border-l-4 border-brand bg-cream p-4 shadow-sm lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:p-6 lg:shadow-none"
    >
      {sources.map((s, i) => (
        <div key={s.id} className={i ? "mt-5 border-t border-line pt-4" : ""}>
          <h2 className="text-sm font-semibold text-soft">{i ? `Client’s reply ${sources.length > 2 ? i : ""}` : "Original request"}</h2>
          <p data-testid={s.id} className="mt-2 font-serif text-lg leading-relaxed break-words whitespace-pre-wrap">
            <Highlighted source={s} active={active} />
          </p>
        </div>
      ))}
    </div>
  );
}
