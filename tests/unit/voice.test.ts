import { describe, expect, it } from "vitest";
import { deepMerge } from "@/lib/voice";

describe("deepMerge (agent settings)", () => {
  const current = {
    agent: { language: "hi", first_message: "Haan bolo!", prompt: { prompt: "old", llm: "gemini-3.5-flash-lite", tools: [{ id: 1 }] } },
    tts: { voice_id: "male", model_id: "eleven_v4_turbo", stability: 0.5 },
    asr: { quality: "high" },
  };
  const patch = { agent: { first_message: "", prompt: { prompt: "new" } }, tts: { voice_id: "female" } };

  it("changes only Parho's fields and keeps the rest of the agent", () => {
    expect(deepMerge(current, patch)).toEqual({
      agent: { language: "hi", first_message: "", prompt: { prompt: "new", llm: "gemini-3.5-flash-lite", tools: [{ id: 1 }] } },
      tts: { voice_id: "female", model_id: "eleven_v4_turbo", stability: 0.5 },
      asr: { quality: "high" },
    });
  });

  it("sets an empty first message (so the agent waits for our kick-off instead of greeting)", () => {
    expect((deepMerge(current, patch).agent as { first_message: string }).first_message).toBe("");
  });

  it("does not modify the original object", () => {
    deepMerge(current, patch);
    expect(current.tts.voice_id).toBe("male");
  });

  it("fills in sections the agent didn't have", () => {
    expect(deepMerge({}, patch)).toEqual(patch);
  });
});
