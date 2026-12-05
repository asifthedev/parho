import { describe, expect, it } from "vitest";
import { untranslated } from "@/lib/translate-check";

describe("untranslated", () => {
  it("catches a word that came back in English", () => {
    expect(untranslated("maximum", "maximum")).toEqual(["maximum"]);
    expect(untranslated("Maximum", "Maximum hadd")).toEqual(["maximum"]);
  });
  it("passes a real translation", () => {
    expect(untranslated("maximum", "zyada se zyada")).toEqual([]);
    expect(untranslated("reliably", "pakkay tareeqay se")).toEqual([]);
  });
  it("ignores short words and long selections", () => {
    expect(untranslated("to be", "to be")).toEqual([]);
    expect(untranslated("this is a long sentence here", "this is a long sentence here")).toEqual([]);
  });
});
