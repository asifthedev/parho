import type { PageTranslation } from "./types";

export type PipelineEvent =
  | { stage: "draft" }
  | { stage: "review" }
  | { stage: "revise"; issues: number }
  // The first draft, shown while the second model reviews it.
  | { stage: "preview"; data: PageTranslation }
  | {
      stage: "done";
      data: PageTranslation;
      model: string;
      review: { model: string; issues: number };
      // Pages used this month on the plan (only on Parho's key).
      usage?: { used: number; limit: number | null };
    }
  | { stage: "error"; error: string };

export type PipelineResult = Extract<PipelineEvent, { stage: "done" }>;

// What the reader sees while a stage runs.
export function stageLabel(ev: PipelineEvent): string | null {
  if (ev.stage === "draft") return "Translating…";
  if (ev.stage === "review") return "Polishing it with a second model…";
  if (ev.stage === "revise") return `Fixing ${ev.issues} ${ev.issues === 1 ? "issue" : "issues"}…`;
  return null;
}

// Reads the NDJSON progress stream from /api/translate and returns the final result.
export async function readPipeline(
  body: ReadableStream<Uint8Array>,
  onStage: (label: string) => void,
  onPreview?: (data: PageTranslation) => void,
): Promise<PipelineResult> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const handle = (line: string): PipelineResult | undefined => {
    if (!line.trim()) return;
    let ev: PipelineEvent;
    try {
      ev = JSON.parse(line) as PipelineEvent;
    } catch {
      return; // A broken line is skipped; the stream either finishes or fails below.
    }
    if (ev.stage === "error") throw new Error(ev.error);
    if (ev.stage === "done") return ev;
    if (ev.stage === "preview") return void onPreview?.(ev.data);
    const label = stageLabel(ev);
    if (label) onStage(label);
  };
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let nl: number;
    while ((nl = buffer.indexOf("\n")) >= 0) {
      const result = handle(buffer.slice(0, nl));
      buffer = buffer.slice(nl + 1);
      if (result) {
        reader.cancel().catch(() => {});
        return result;
      }
    }
  }
  // The last event may arrive without a trailing newline.
  const result = handle(buffer + decoder.decode());
  if (result) return result;
  throw new Error("The translation stopped before it finished. Please try again.");
}
