import { describe, expect, it } from "vitest";
import { DEFAULT_LANG, LANGUAGES, VOICE_LANGUAGES, language, rowLang, voiceLanguage } from "@/lib/languages";
import { parseTranslation } from "@/lib/translate";

describe("languages", () => {
  it("falls back to Roman Urdu for unknown or missing ids", () => {
    expect(language(undefined).id).toBe(DEFAULT_LANG);
    expect(language("xx").id).toBe(DEFAULT_LANG);
    expect(rowLang(undefined)).toBe("roman-ur");
    expect(rowLang("hi")).toBe("hi");
  });

  it("gives every translation language a voice language that exists", () => {
    for (const l of LANGUAGES) expect(VOICE_LANGUAGES.some((v) => v.id === l.voice)).toBe(true);
  });

  it("falls back to Urdu voice for unknown ids", () => {
    expect(voiceLanguage("zz").id).toBe("ur");
  });
});

describe("parseTranslation script handling", () => {
  const json = JSON.stringify({ blocks: [{ type: "paragraph", text: "یہ ایک کتاب ہے" }], glossary: [] });

  it("keeps Urdu script for non-Latin languages", () => {
    expect(parseTranslation(json, false)?.blocks[0]).toEqual({ type: "paragraph", text: "یہ ایک کتاب ہے" });
  });

  it("strips Urdu script for Roman Urdu", () => {
    expect(parseTranslation(json, true)?.blocks ?? []).toHaveLength(0);
  });
});
