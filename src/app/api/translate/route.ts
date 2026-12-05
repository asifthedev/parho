import type { GoogleGenAI } from "@google/genai";
import { z } from "zod";
import { pageNumber, readBody, sha256 } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { assertCanTranslate, countPage, getUsage } from "@/lib/billing";
import { CRITIC_MODEL, MODEL, errorResponse, geminiMessage, getGemini, trackGeminiQuota, withBusyRetry } from "@/lib/gemini";
import { saveTranslation } from "@/lib/store";
import { NON_LATIN, cutHints, parseTranslation } from "@/lib/translate";
import { DEFAULT_LANG, LANG_IDS, type Language, language } from "@/lib/languages";
import { TRANSLATION_VERSION } from "@/lib/types";

const schema = {
  type: "object",
  properties: {
    blocks: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["heading", "paragraph", "quote", "list"] },
          text: { type: "string" },
          items: { type: "array", items: { type: "string" } },
        },
        required: ["type"],
      },
    },
    glossary: {
      type: "array",
      items: {
        type: "object",
        properties: {
          word: { type: "string" },
          meaning: { type: "string" },
        },
        required: ["word", "meaning"],
      },
    },
  },
  required: ["blocks", "glossary"],
};

const SYSTEM = `You translate one page of an English book into Roman Urdu (Urdu written in Latin letters).

Language style (most important):
- Write the way young Pakistanis talk and text in daily life: simple Urdu mixed with common English words.
- Keep everyday English words in English: business, customer, offer, price, value, profit, money, problem,
  idea, product, service, market, sale, team, goal, result, skill, confidence, mistake, chapter, book.
- Never use heavy, bookish or poetic Urdu. Avoid words like: taqseem, salahiyat, mutabiq, qabil, samjhauta,
  hasil, tajurbat, safhat, ikhtiyar, maqsad, zariya, mehnat-kash, khwahish, bil-akhir.
  Use simple words or the English word instead.
- Short, clear sentences. If a simple person in Karachi or Lahore would not say it, rewrite it.

Example:
English: "My career can be broken into two chapters: the first was 15 years of trying to figure out why I was not fulfilling my potential."
Bad (too formal): "Mere career ko do hisson mein taqseem kiya ja sakta hai: pehla hissa 15 saal yeh samajhne mein guzra ke main apni salahiyat ke mutabiq kaam kyun nahi kar pa raha."
Good: "Mera career do parts mein hai. Pehle 15 saal main yehi samajhne ki koshish karta raha ke main apne potential tak kyun nahi pohanch pa raha."

Rules:
- Translate EVERYTHING on the page into Roman Urdu: headings, quotes, testimonials, reviews, captions and lists.
  Never copy an English sentence as it is. Quotes, testimonials and every list item must also be translated.
  Common English words inside a sentence are fine; whole English sentences or list items are not.
- Write ONLY in Latin letters (a-z). Never use Urdu, Arabic or Hindi script, not even one word.
- Translate the meaning, not word by word.
- Keep the original order. One English paragraph = one "paragraph" block.

Reading flow (make it easy to read):
- You may lightly polish the Roman Urdu so it reads smoothly: fix broken line breaks, join sentences that the
  PDF split, and reorder a few words. Do NOT change the meaning, do NOT add new ideas, do NOT summarize.
- A page often starts or ends in the middle of a sentence. Use the context from the previous and next page
  (if given) to understand it:
  - If the page ENDS mid-sentence, finish that sentence naturally using the next page's start, then stop.
  - If the page STARTS mid-sentence, begin with "..." and translate the fragment so it reads as a complete thought.
- Never translate the context sections themselves beyond what is needed to finish a cut sentence.
- Chapter or section titles = "heading". Translate English headings too, for example
  "What's In It For You?" -> "Is mein aap ka kya faida hai?". Bullet or numbered points = "list" with "items".
- An important single line, rule or famous saying = "quote".
- Keep names, brand names, book titles, numbers and technical terms in English.
- Skip page numbers, running headers and footers.

Bold (to make the page easy to scan):
- Wrap important words in **double asterisks**. Use it for:
  - a term that is followed by a colon and an explanation, e.g. "**Grand Slam Offer:** aisa offer jo...".
  - names of concepts, frameworks or steps the author introduces.
  - the single most important phrase of a paragraph, if there is one.
- At most 2 to 3 bold parts per paragraph. Bold a term only the first time it appears on the page. Never bold a whole sentence. No other markdown (no #, no _, no lists with -).
- Glossary: 3 to 6 difficult English words or phrases from this page, each with a short, simple meaning in everyday Roman Urdu. The meaning must be easier than the word itself.
- If the page is empty or only an image, return empty blocks and empty glossary.`;

// The same page rules for every other language. Roman Urdu keeps its own tuned prompt above.
function systemFor(lang: Language): string {
  if (lang.id === DEFAULT_LANG) return SYSTEM;
  return `You translate one page of an English book into ${lang.target}.

Language style (most important):
- ${lang.style}
- Short, clear sentences. If a normal person would not say it this way, rewrite it.

Rules:
- Translate EVERYTHING on the page into ${lang.target}: headings, quotes, testimonials, reviews, captions and lists.
  Never copy an English sentence as it is. Quotes, testimonials and every list item must also be translated.
- ${lang.script}
- Translate the meaning, not word by word.
- Keep the original order. One English paragraph = one "paragraph" block.

Reading flow (make it easy to read):
- You may lightly polish the translation so it reads smoothly: fix broken line breaks, join sentences that the
  PDF split, and reorder a few words. Do NOT change the meaning, do NOT add new ideas, do NOT summarize.
- A page often starts or ends in the middle of a sentence. Use the context from the previous and next page
  (if given) to understand it:
  - If the page ENDS mid-sentence, finish that sentence naturally using the next page's start, then stop.
  - If the page STARTS mid-sentence, begin with "..." and translate the fragment so it reads as a complete thought.
- Never translate the context sections themselves beyond what is needed to finish a cut sentence.
- Chapter or section titles = "heading"; translate them too. Bullet or numbered points = "list" with "items".
- An important single line, rule or famous saying = "quote".
- Keep names, brand names, book titles and numbers as they are.
- Skip page numbers, running headers and footers.

Bold (to make the page easy to scan):
- Wrap important words in **double asterisks**: a term followed by a colon and an explanation, names of concepts,
  frameworks or steps the author introduces, and the single most important phrase of a paragraph, if there is one.
- At most 2 to 3 bold parts per paragraph. Bold a term only the first time it appears on the page. Never bold a whole sentence. No other markdown (no #, no _, no lists with -).
- Glossary: 3 to 6 difficult English words or phrases from this page ("word" stays in English), each with a short, simple meaning in ${lang.target}. The meaning must be easier than the word itself.
- If the page is empty or only an image, return empty blocks and empty glossary.`;
}

// bookId + page: where to save the result in the cloud. A real book page is far below these limits.
const Body = z
  .object({
    text: z.string().max(40_000).optional(),
    // Base64 JPEG of a scanned page (no data: prefix).
    image: z.string().max(3_000_000).regex(/^[A-Za-z0-9+/=]+$/).optional(),
    prevTail: z.string().max(2_000).optional(),
    nextHead: z.string().max(2_000).optional(),
    bookId: sha256.optional(),
    page: pageNumber.optional(),
    // The language to translate into; Roman Urdu when missing.
    lang: z.enum(LANG_IDS).optional(),
  })
  .refine((b) => b.text?.trim() || b.image, "Send page text or a page image.");

// ---------- Critic ----------

type Issue = { quote: string; problem: string; fix: string };

const critiqueSchema = {
  type: "object",
  properties: {
    issues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          quote: { type: "string", description: "The exact words from the Roman Urdu draft that have the problem." },
          problem: { type: "string", description: "What is wrong, in one short English sentence." },
          fix: { type: "string", description: "The better Roman Urdu wording." },
        },
        required: ["quote", "problem", "fix"],
      },
    },
  },
  required: ["issues"],
};

const CRITIC_SYSTEM = `You are a strict reviewer of Roman Urdu translations. You are a native Urdu speaker from Karachi.
You get an English book page and a Roman Urdu draft translation of it (JSON).
Find the places where a native Pakistani speaker would NOT say it this way. Look for:
- heavy, bookish, poetic or Hindi-style words that people do not use in daily talk (e.g. taqseem, salahiyat, mutabiq, amada, qaim, safhat)
- word-by-word translation that sounds unnatural or awkward
- wrong or lost meaning compared with the English
- sentences or list items left in English, or anything written in Urdu/Arabic/Hindi script
- grammar mistakes, wrong gender or verb forms, broken or cut sentences
- a mix of "aap" and "tum" for the reader on the same page
Do NOT flag common English words used inside a Roman Urdu sentence (business, offer, customer, value); that is the wanted style.
Return at most 12 issues, the most important first. If the draft is already natural and correct, return an empty list.`;

function criticFor(lang: Language): string {
  if (lang.id === DEFAULT_LANG) return CRITIC_SYSTEM;
  return `You are a strict reviewer of ${lang.target} translations. You are a native speaker.
You get an English book page and a draft translation of it (JSON).
Find the places where a native speaker would NOT say it this way. Look for:
- heavy, bookish, poetic or overly formal words that people do not use in daily life (wanted style: ${lang.style})
- word-by-word translation that sounds unnatural or awkward
- wrong or lost meaning compared with the English
- sentences or list items left in English, or text in the wrong script (${lang.script})
- grammar mistakes, broken or cut sentences, an inconsistent way of addressing the reader
Return at most 12 issues, the most important first. If the draft is already natural and correct, return an empty list.`;
}

const REVISE_NOTE = `Below is your earlier draft translation of this page and a native reviewer's notes.
Rewrite the translation applying every fix the reviewer gave. Keep everything else as it is.
Keep the same JSON structure, the same blocks order, the bold markers and the glossary (fix glossary meanings if noted).`;

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

// `preferred` is the model to start with; when Google is busy it retries, then falls back to the other model.
async function generate(ai: GoogleGenAI, preferred: string, system: string, parts: Part[], responseSchema: object, temperature: number) {
  const plan = preferred === MODEL ? [MODEL, MODEL, CRITIC_MODEL] : [CRITIC_MODEL, CRITIC_MODEL, MODEL];
  return withBusyRetry(async (model) => {
    const res = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: { systemInstruction: system, responseMimeType: "application/json", responseJsonSchema: responseSchema, temperature },
    });
    return res.text ?? "{}";
  }, plan);
}

// Translating with review can take a while on long pages.
export const maxDuration = 120;

export async function POST(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  let body: z.infer<typeof Body>;
  let ai: GoogleGenAI;
  let hosted: boolean;
  try {
    body = await readBody(req, Body, 4_000_000);
    ({ ai, hosted } = await getGemini(userId));
    // Pages on Parho's key count toward the plan; stop before spending anything when the month's pages are used.
    if (hosted) await assertCanTranslate(userId);
  } catch (err) {
    return errorResponse(err);
  }
  const { text, image, prevTail, nextHead, bookId, page } = body;
  const lang = language(body.lang);
  const system = systemFor(lang);

  const source: Part[] = image
    ? [
        { inlineData: { mimeType: "image/jpeg", data: image } },
        { text: "This is a scanned book page. Read it and translate it." },
      ]
    : [
        {
          text: [
            prevTail && `END OF PREVIOUS PAGE (context only, do not translate):\n${prevTail}`,
            `PAGE TO TRANSLATE:\n${text}`,
            nextHead && `START OF NEXT PAGE (context only, do not translate):\n${nextHead}`,
            ...cutHints(text ?? "", !!nextHead),
          ]
            .filter(Boolean)
            .join("\n\n---\n\n"),
        },
      ];

  // Stream progress as NDJSON so the reader sees each stage: draft -> review -> fix -> done.
  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      // The reader may leave the page mid-way; then the stream is closed and sending is a no-op.
      const send = (event: object) => {
        try {
          controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
        } catch {}
      };
      try {
        // 1. Draft
        send({ stage: "draft" });
        let draft = await generate(ai, MODEL, system, source, schema, 0.3);
        if (lang.latin && NON_LATIN.test(draft)) {
          draft = await generate(
            ai,
            MODEL,
            system,
            [...source, { text: "Your last answer had Urdu script. Write every word in Latin letters only." }],
            schema,
            0.3,
          );
        }

        // Show the draft right away; the reader starts reading while the review runs.
        const preview = parseTranslation(draft, lang.latin);
        if (preview) send({ stage: "preview", data: preview });

        // 2. Critic (a different, stronger model)
        send({ stage: "review" });
        let issues: Issue[] = [];
        try {
          const english: Part[] = image ? source.slice(0, 1) : [{ text: `ENGLISH PAGE:\n${text}` }];
          const critique = await generate(
            ai,
            CRITIC_MODEL,
            criticFor(lang),
            [...english, { text: `${lang.label.toUpperCase()} DRAFT (JSON):\n${draft}` }],
            critiqueSchema,
            0.2,
          );
          issues = (JSON.parse(critique) as { issues?: Issue[] }).issues ?? [];
        } catch {
          // If the reviewer fails, the draft is still a usable result.
          issues = [];
        }

        // 3. Revise with the reviewer's notes
        let final = draft;
        if (issues.length > 0) {
          send({ stage: "revise", issues: issues.length });
          const notes = issues.map((i, n) => `${n + 1}. "${i.quote}" -> ${i.fix} (${i.problem})`).join("\n");
          final = await generate(
            ai,
            MODEL,
            system,
            [...source, { text: `${REVISE_NOTE}\n\nDRAFT:\n${draft}\n\nREVIEWER NOTES:\n${notes}` }],
            schema,
            0.2,
          );
        }

        // If the revised JSON is broken, the draft is still a good translation.
        const data = parseTranslation(final, lang.latin) ?? parseTranslation(draft, lang.latin);
        if (!data) throw new Error("The translation came back empty. Please try again.");
        const review = { model: CRITIC_MODEL, issues: issues.length };
        if (bookId && page) {
          // A failed save only costs the cloud copy; the browser still keeps the page.
          await saveTranslation(userId, { bookId, page, data, model: MODEL, lang: lang.id, review, v: TRANSLATION_VERSION }).catch(
            (err) => console.error("Saving translation failed", err),
          );
        }
        let usage: Awaited<ReturnType<typeof getUsage>>["pages"] | undefined;
        if (hosted) {
          await countPage(userId);
          usage = (await getUsage(userId)).pages;
        }
        send({ stage: "done", data, model: MODEL, lang: lang.id, review, usage });
        await trackGeminiQuota(userId);
      } catch (err) {
        console.error("Translation failed", err);
        await trackGeminiQuota(userId, err);
        send({ stage: "error", error: geminiMessage(err) ?? "The translation failed. Please try again." });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, { headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" } });
}
