// Shared by the browser and the server.

// The browser sends this right after a Talk call connects, so the agent starts explaining without being asked.
// The transcript hides it.
export const EXPLAIN_TRIGGER = "Explain the selected text.";

export type Json = Record<string, unknown>;

// Merges Parho's agent settings into the agent's current config, keeping every other setting.
export function deepMerge(base: Json, patch: Json): Json {
  const out: Json = { ...base };
  for (const [k, v] of Object.entries(patch)) {
    const b = out[k];
    const bothObjects = v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" && !Array.isArray(b);
    out[k] = bothObjects ? deepMerge(b as Json, v as Json) : v;
  }
  return out;
}

// "webrtc": lowest delay. "websocket": audio plays through the normal output, so screen recorders (Loom, OBS) capture it.
export type VoiceMode = "webrtc" | "websocket";
