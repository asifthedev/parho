import { describe, expect, it } from "vitest";
import { NON_LATIN, cutHints, parseTranslation } from "@/lib/translate";

describe("cutHints", () => {
  it("adds no hints for a page that starts and ends cleanly", () => {
    expect(cutHints("The offer. It works.", true)).toEqual([]);
  });

  it("notices a page that starts mid-sentence", () => {
    const [hint] = cutHints("and then the customer left.", false);
    expect(hint).toMatch(/starts in the middle of a sentence/);
  });

  it("notices a page that ends mid-sentence only when there is a next page", () => {
    expect(cutHints("The best offers are", true)[0]).toMatch(/ends in the middle/);
    expect(cutHints("The best offers are", false)).toEqual([]);
  });

  it("does not crash or hint on empty text", () => {
    expect(cutHints("   ", true)).toEqual([]);
  });
});

describe("parseTranslation", () => {
  const good = { blocks: [{ type: "paragraph", text: "Yeh **offer** hai." }], glossary: [{ word: "offer", meaning: "pesh kash" }] };

  it("accepts a normal translation", () => {
    expect(parseTranslation(JSON.stringify(good))).toEqual(good);
  });

  it("strips Urdu/Arabic/Hindi script the model slipped in", () => {
    const out = parseTranslation(JSON.stringify({ blocks: [{ type: "paragraph", text: "Yeh کتاب hai" }], glossary: [] }));
    expect(out?.blocks[0]).toEqual({ type: "paragraph", text: "Yeh  hai" });
    expect(NON_LATIN.test(JSON.stringify(out))).toBe(false);
  });

  it("returns null for broken JSON instead of throwing", () => {
    expect(parseTranslation("{not json")).toBeNull();
    expect(parseTranslation("null")).toBeNull();
    expect(parseTranslation('"just a string"')).toBeNull();
  });

  it("drops blocks without text and lists without items", () => {
    const out = parseTranslation(
      JSON.stringify({
        blocks: [{ type: "paragraph" }, { type: "list", items: [] }, { type: "list", items: ["a", 3, ""] }, null, { type: "weird", text: "x" }],
        glossary: [{ word: "a" }, { word: "b", meaning: "c" }],
      }),
    );
    expect(out).toEqual({
      blocks: [
        { type: "list", items: ["a"] },
        { type: "paragraph", text: "x" },
      ],
      glossary: [{ word: "b", meaning: "c" }],
    });
  });

  it("treats a missing glossary as empty", () => {
    expect(parseTranslation(JSON.stringify({ blocks: [] }))).toEqual({ blocks: [], glossary: [] });
  });
});
