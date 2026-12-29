"use client";
import { briefToText, buildBrief } from "@/lib/brief";
import type { Point } from "@/lib/types";
import { CopyButton } from "./CopyButton";

/** The user's text for a section, and the automatic text it replaced. */
export type BriefEdits = Record<string, { text: string; base: string }>;

export function BriefEditor({ points, edits, setEdits }: { points: Point[]; edits: BriefEdits; setEdits: (e: BriefEdits) => void }) {
  const sections = buildBrief(points);
  const texts = Object.fromEntries(Object.entries(edits).map(([k, v]) => [k, v.text]));

  return (
    <section id="brief" className="scroll-mt-[32vh] pt-12 lg:scroll-mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-serif text-2xl font-bold">Draft brief</h2>
        <CopyButton label="Copy brief" text={briefToText(sections, texts)} />
      </div>
      <p className="mt-2 text-soft">Filled in from Confirmed points only. You can edit every section; the copy includes your edits.</p>
      {sections.map((s) => {
        const edit = edits[s.key];
        return (
          <div key={s.key} className="mt-5">
            <label className="block font-semibold" htmlFor={`brief-${s.key}`}>{s.title}</label>
            <textarea
              id={`brief-${s.key}`}
              className="field mt-1 field-sizing-content"
              rows={Math.max(2, (edit?.text ?? s.text).split("\n").length)}
              value={edit?.text ?? s.text}
              onChange={(e) => setEdits({ ...edits, [s.key]: { text: e.target.value, base: s.text } })}
            />
            {edit && (
              <p className="text-sm text-soft">
                {edit.base === s.text ? "Edited by you. " : "The points changed after your edit. "}
                <button type="button" className="link" onClick={() => { const { [s.key]: _, ...rest } = edits; setEdits(rest); }}>
                  Use the automatic text
                </button>
              </p>
            )}
          </div>
        );
      })}
    </section>
  );
}
