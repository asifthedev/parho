import { pageTranslation } from "./api";
import type { Block, PageTranslation } from "./types";

// Pure helpers for the translation pipeline, kept here so they can be unit tested.

// Arabic, Urdu and Devanagari script ranges.
export const NON_LATIN = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿ऀ-ॿ]/;
const NON_LATIN_ALL = new RegExp(NON_LATIN.source, "g");

// Tell the model directly when the page is cut mid-sentence. It ignores the general rule otherwise.
export function cutHints(text: string, hasNext: boolean): string[] {
  const t = text.trim();
  const hints: string[] = [];
  if (/^[a-z,;:)\]]/.test(t)) {
    hints.push(
      `NOTE: This page starts in the middle of a sentence ("${t.slice(0, 60)}..."). Start your first paragraph with "..." and translate that fragment too (for example "...thing," becomes "...cheez,"). Make it read as one smooth paragraph, not a separate tiny line.`,
    );
  }
  if (hasNext && t && !/[.!?…"'”’)\]]$/.test(t)) {
    hints.push(
      `NOTE: This page ends in the middle of a sentence ("...${t.slice(-60)}"). Finish this last sentence using the START OF NEXT PAGE, so it ends with a full stop. Do not translate anything after that sentence.`,
    );
  }
  return hints;
}

// Turns the model's JSON into a safe PageTranslation: strips non-Latin script (for Latin-letter languages), drops malformed
// blocks, and returns null if nothing usable is left (the caller then falls back or fails).
// `latin`: the language is written in Latin letters, so Urdu/Arabic/Hindi script is a mistake and is removed.
export function parseTranslation(json: string, latin = true): PageTranslation | null {
  let raw: unknown;
  try {
    raw = JSON.parse(latin ? json.replace(NON_LATIN_ALL, "") : json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  const r = raw as { blocks?: unknown[]; glossary?: unknown[] };
  // The schema lets the model omit "text" or "items"; keep only blocks that make sense.
  const blocks = (Array.isArray(r.blocks) ? r.blocks : []).flatMap((b): Block[] => {
    const block = (b ?? {}) as { type?: string; text?: unknown; items?: unknown };
    if (block.type === "list") {
      const items = Array.isArray(block.items) ? block.items.filter((i): i is string => typeof i === "string" && !!i.trim()) : [];
      return items.length ? [{ type: "list", items }] : [];
    }
    if (typeof block.text !== "string" || !block.text.trim()) return [];
    const type = block.type === "heading" || block.type === "quote" ? block.type : "paragraph";
    return [{ type, text: block.text }];
  });
  const glossary = (Array.isArray(r.glossary) ? r.glossary : []).filter(
    (g): g is { word: string; meaning: string } =>
      !!g && typeof (g as { word?: unknown }).word === "string" && typeof (g as { meaning?: unknown }).meaning === "string",
  );
  const parsed = pageTranslation.safeParse({ blocks, glossary: glossary.map(({ word, meaning }) => ({ word, meaning })) });
  return parsed.success ? (parsed.data as PageTranslation) : null;
}
