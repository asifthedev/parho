import { z } from "zod";
import { readBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { untranslated } from "@/lib/translate-check";
import { errorResponse, getUserGemini, trackGeminiQuota, withBusyRetry } from "@/lib/gemini";
import { DEFAULT_LANG, LANG_IDS, type Language, language } from "@/lib/languages";

type Mode = "explain" | "translate" | "ocr" | "chat";

const Body = z
  .object({
    // For "chat" this is the reader's question.
    selection: z.string().max(8_000).optional(),
    // Base64 JPEG (no data: prefix) of an area the reader boxed on a scanned page.
    image: z.string().max(2_000_000).regex(/^[A-Za-z0-9+/=]+$/).optional(),
    context: z.string().max(40_000).optional(),
    mode: z.enum(["explain", "translate", "ocr", "chat"]),
    // Earlier questions and answers of this page's chat, oldest first.
    history: z
      .array(z.object({ q: z.string().max(4_000), a: z.string().max(6_000) }))
      .max(12)
      .optional(),
    // The language to answer in; Roman Urdu when missing.
    lang: z.enum(LANG_IDS).optional(),
  })
  .refine((b) => b.selection?.trim() || b.image, "Nothing selected.");

const STYLE = `Write the way young Pakistanis talk in daily life: simple Urdu mixed with common English words
(business, customer, offer, price, value, problem, idea, result). Never use heavy, bookish or poetic Urdu.`;

const SYSTEM: Record<Mode, string> = {
  explain: `The user selected a part of an English book they did not understand (as text or as an image of the page).
Explain it in simple Roman Urdu (Urdu in Latin script), in 2 to 4 short sentences.
${STYLE}
Say what the author means and why it matters. Use the page context only to understand it.
Write ONLY in Latin letters (a-z), never Urdu, Arabic or Hindi script.
You may wrap 1 or 2 key words in **double asterisks** to make them bold, each only once. No other markdown.`,
  translate: `Translate the selected English text (given as text or as an image of the page) into natural, easy Roman Urdu (Urdu in Latin script).
The reader asked because they do NOT know these English words, so give their meaning in Urdu.
NEVER return a selected English word as it is (wrong: "maximum" -> "maximum"; right: "maximum" -> "zyada se zyada").
Use the meaning that fits this page.
If the selection is 1 to 3 words: answer with only its Urdu meaning, 1 to 5 words, nothing else.
If it is longer: translate it into simple, everyday Urdu. Every hard English word in it must be in Urdu;
only people's names, brand names and numbers stay in English.
Never use heavy, bookish or poetic Urdu.
Write ONLY in Latin letters (a-z), never Urdu, Arabic or Hindi script. Plain text only, no markdown.`,
  ocr: `Read the image of a book page area and return exactly the English text in it, as plain text.
Join lines that belong to the same sentence. Do not add anything else.`,
  chat: `You are a reading tutor chatting with a Pakistani reader about one page of an English book (the page text is given).
Answer the reader's question about this page in simple Roman Urdu (Urdu in Latin script), short and to the point: 1 to 4 sentences.
${STYLE}
Base answers on the page. When the reader asks for an example or more detail than the page gives, give your own simple,
everyday example (Pakistani life, shops, jobs, studies) that fits the page's idea; never say the page has no example.
If the question is not about the page, answer briefly and bring it back to the book.
If the reader writes in English, still answer in Roman Urdu. No greetings, no filler.
Write ONLY in Latin letters (a-z), never Urdu, Arabic or Hindi script.
You may wrap 1 or 2 key words in **double asterisks** to make them bold. No other markdown.`,
};

// Every language except Roman Urdu (which keeps its tuned prompts above) uses these.
function systemFor(mode: Mode, lang: Language): string {
  if (lang.id === DEFAULT_LANG || mode === "ocr") return SYSTEM[mode];
  const style = `${lang.style}
${lang.script}`;
  if (mode === "explain") {
    return `The user selected a part of an English book they did not understand (as text or as an image of the page).
Explain it in ${lang.target}, in 2 to 4 short, simple sentences.
${style}
Say what the author means and why it matters. Use the page context only to understand it.
You may wrap 1 or 2 key words in **double asterisks** to make them bold, each only once. No other markdown.`;
  }
  if (mode === "translate") {
    return `Translate the selected English text (given as text or as an image of the page) into natural, easy ${lang.target}.
The reader asked because they do NOT know these English words, so give their meaning.
NEVER return a selected English word as it is. Use the meaning that fits this page.
If the selection is 1 to 3 words: answer with only its meaning, 1 to 5 words, nothing else.
If it is longer: translate it into simple, everyday language. Only people's names, brand names and numbers stay as they are.
${style}
Plain text only, no markdown.`;
  }
  return `You are a reading tutor chatting with a reader about one page of an English book (the page text is given).
Answer the reader's question about this page in ${lang.target}, short and to the point: 1 to 4 sentences.
${style}
Base answers on the page. When the reader asks for an example or more detail than the page gives, give your own simple,
everyday example that fits the page's idea; never say the page has no example.
If the question is not about the page, answer briefly and bring it back to the book.
Whatever language the reader writes in, answer in ${lang.target}. No greetings, no filler.
You may wrap 1 or 2 key words in **double asterisks** to make them bold. No other markdown.`;
}

export async function POST(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const { selection, image, context, mode, history, lang: langId } = await readBody(req, Body, 3_000_000);
    const lang = language(langId);

    const text = [
      context && `${mode === "chat" ? "Page text" : "Page context"}:\n${context.slice(0, mode === "chat" ? 12_000 : 4_000)}`,
      mode === "chat" && history?.length
        ? `Earlier in this chat:\n${history.map((h) => `Reader: ${h.q}\nYou: ${h.a}`).join("\n\n")}`
        : null,
      selection?.trim() && `${mode === "chat" ? "Reader's question" : "Selected text"}:\n${selection}`,
      image && "The selected area of the page is in the image.",
    ]
      .filter(Boolean)
      .join("\n\n");
    const parts = image ? [{ inlineData: { mimeType: "image/jpeg", data: image } }, { text }] : [{ text }];
    const ai = await getUserGemini(userId);

    const ask = (prompt: string) =>
      withBusyRetry(async (model) => {
        const res = await ai.models.generateContent({
          model,
          contents: [{ role: "user", parts: image ? [parts[0], { text: prompt }] : [{ text: prompt }] }],
          config: { systemInstruction: systemFor(mode, lang), temperature: mode === "ocr" ? 0 : 0.3 },
        });
        return res.text?.trim() ?? "";
      });

    let answer = await ask(text);
    // A word translation that only repeats the English word teaches nothing: ask once more, firmly.
    // Not for Simple English, where keeping an easy English word is fine.
    const kept = mode === "translate" && selection && lang.id !== "en" ? untranslated(selection, answer) : [];
    if (kept.length) {
      const again = await ask(
        `${text}\n\nYour last answer was "${answer}". It kept these English words: ${kept.join(", ")}. Give their meaning in ${lang.id === DEFAULT_LANG ? "Urdu" : lang.target} instead.`,
      );
      if (again && untranslated(selection!, again).length < kept.length) answer = again;
    }
    await trackGeminiQuota(userId);
    return Response.json({ text: answer });
  } catch (err) {
    await trackGeminiQuota(userId, err);
    return errorResponse(err);
  }
}
