"use client";
import { useState } from "react";

export function CopyButton({ text, label, disabled }: { text: string; label: string; disabled?: boolean }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("done");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }
  return (
    <button type="button" className="btn-main" onClick={copy} disabled={disabled}>
      <span aria-live="polite">{state === "done" ? "Copied" : state === "failed" ? "Copy blocked by browser" : label}</span>
    </button>
  );
}
