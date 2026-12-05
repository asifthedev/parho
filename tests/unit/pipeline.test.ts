import { describe, expect, it } from "vitest";
import { readPipeline } from "@/lib/pipeline";

// A ReadableStream that delivers the given chunks, like a slow network would.
function stream(chunks: string[]) {
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(c) {
      for (const ch of chunks) c.enqueue(enc.encode(ch));
      c.close();
    },
  });
}

const done = { stage: "done", data: { blocks: [], glossary: [] }, model: "m", review: { model: "r", issues: 1 } };

describe("readPipeline", () => {
  it("reports each stage and returns the result", async () => {
    const stages: string[] = [];
    const body = [{ stage: "draft" }, { stage: "review" }, { stage: "revise", issues: 2 }, done].map((e) => JSON.stringify(e) + "\n");
    const result = await readPipeline(stream(body), (s) => stages.push(s));
    expect(result.model).toBe("m");
    expect(stages).toEqual(["Translating…", "Polishing it with a second model…", "Fixing 2 issues…"]);
  });

  it("hands over the draft preview before the final result", async () => {
    const previews: unknown[] = [];
    const draft = { blocks: [{ type: "paragraph", text: "draft" }], glossary: [] };
    const body = [{ stage: "draft" }, { stage: "preview", data: draft }, { stage: "review" }, done].map((e) => JSON.stringify(e) + "\n");
    const result = await readPipeline(stream(body), () => {}, (d) => previews.push(d));
    expect(previews).toEqual([draft]);
    expect(result.stage).toBe("done");
  });

  it("handles events split across network chunks", async () => {
    const text = JSON.stringify({ stage: "draft" }) + "\n" + JSON.stringify(done) + "\n";
    const chunks = Array.from({ length: Math.ceil(text.length / 7) }, (_, i) => text.slice(i * 7, i * 7 + 7));
    await expect(readPipeline(stream(chunks), () => {})).resolves.toMatchObject({ stage: "done" });
  });

  it("accepts a final event without a trailing newline", async () => {
    await expect(readPipeline(stream([JSON.stringify(done)]), () => {})).resolves.toMatchObject({ stage: "done" });
  });

  it("throws the server's error message", async () => {
    await expect(readPipeline(stream([JSON.stringify({ stage: "error", error: "Quota used up" }) + "\n"]), () => {})).rejects.toThrow(
      "Quota used up",
    );
  });

  it("fails clearly if the stream ends early or sends garbage", async () => {
    await expect(readPipeline(stream(['{"stage":"draft"}\n', "garbage\n"]), () => {})).rejects.toThrow(/stopped before it finished/);
  });

  it("says 1 issue, not 1 issues", async () => {
    const stages: string[] = [];
    await readPipeline(stream([JSON.stringify({ stage: "revise", issues: 1 }) + "\n", JSON.stringify(done)]), (s) => stages.push(s));
    expect(stages).toEqual(["Fixing 1 issue…"]);
  });
});
