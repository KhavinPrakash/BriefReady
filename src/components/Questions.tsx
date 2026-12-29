"use client";
import { useState } from "react";
import { buildQuestions, priority, questionsToText, SHORT_LIST, type QuestionEdits } from "@/lib/ranking";
import type { Point } from "@/lib/types";
import { CopyButton } from "./CopyButton";

export function Questions({ points, edits, setEdits }: { points: Point[]; edits: QuestionEdits; setEdits: (e: QuestionEdits) => void }) {
  const [all, setAll] = useState(false);
  const questions = buildQuestions(points, edits);
  const shown = all ? questions : questions.slice(0, SHORT_LIST);

  function move(index: number, by: number) {
    const order = questions.map((q) => q.pointId);
    [order[index], order[index + by]] = [order[index + by], order[index]];
    setEdits({ ...edits, order });
  }

  return (
    <section id="questions" className="scroll-mt-[32vh] pt-12 lg:scroll-mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl font-bold">Questions for the client</h2>
        <CopyButton label="Copy questions" text={questionsToText(shown)} disabled={!shown.length} />
      </div>
      <p className="mt-2 text-soft">The ones that affect scope, cost and deadline most come first. Edit, move or remove any of them.</p>
      {!shown.length && <p className="mt-4">No open questions.</p>}
      <ol className="mt-3">
        {shown.map((q, i) => (
          <li key={q.pointId} className="flex gap-3 border-b border-line py-3">
            <span className="w-6 pt-3 font-serif text-xl font-bold text-brand">{i + 1}</span>
            <div className="min-w-0 flex-1">
              <textarea
                aria-label={`Question ${i + 1}`}
                className="field field-sizing-content"
                rows={2}
                maxLength={500}
                value={q.text}
                onChange={(e) => setEdits({ ...edits, text: { ...edits.text, [q.pointId]: e.target.value } })}
              />
              <div className="flex flex-wrap items-center gap-x-4">
                <span className="text-sm text-soft" title={`0.4 × scope ${q.impact.scope} + 0.3 × cost ${q.impact.cost} + 0.3 × deadline ${q.impact.deadline}`}>
                  Priority {priority(q.impact).toFixed(1)} of 3
                </span>
                <button type="button" className="link" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move question ${i + 1} up`}>Up</button>
                <button type="button" className="link" disabled={i === shown.length - 1} onClick={() => move(i, 1)} aria-label={`Move question ${i + 1} down`}>Down</button>
                <button type="button" className="link" onClick={() => setEdits({ ...edits, removed: [...edits.removed, q.pointId] })} aria-label={`Remove question ${i + 1}`}>Remove</button>
              </div>
            </div>
          </li>
        ))}
      </ol>
      {questions.length > SHORT_LIST && (
        <button type="button" className="link mt-2" onClick={() => setAll(!all)}>
          {all ? `Show only the top ${SHORT_LIST}` : `Show ${questions.length - SHORT_LIST} more`}
        </button>
      )}
    </section>
  );
}
