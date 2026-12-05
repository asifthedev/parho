import { GoogleGenAI } from "@google/genai";
import { AppError, errorResponse as baseErrorResponse } from "./api";
import { geminiKeyFor } from "./billing";
import { MissingKeyError, markLimit, missingKeyResponse } from "./keys";

export const MODEL = process.env.PARHO_GEMINI_MODEL ?? "gemini-3.5-flash-lite";
// A second, stronger model that reviews each translation for natural, native Urdu.
export const CRITIC_MODEL = process.env.PARHO_GEMINI_CRITIC_MODEL ?? "gemini-3.5-flash";

// Parho's Gemini key (or the user's own, when user keys are switched on and they saved one).
// `hosted`: Parho pays, so the request counts toward the plan.
export async function getGemini(userId: string): Promise<{ ai: GoogleGenAI; hosted: boolean }> {
  const { key, hosted } = await geminiKeyFor(userId);
  return { ai: new GoogleGenAI({ apiKey: key }), hosted };
}

export async function getUserGemini(userId: string): Promise<GoogleGenAI> {
  return (await getGemini(userId)).ai;
}

const BUSY = /\b(503|429)\b|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// Google sometimes answers 503 (busy) or 429. Retry the main model, then try the other one.
export async function withBusyRetry<T>(run: (model: string) => Promise<T>, plan = [MODEL, MODEL, CRITIC_MODEL]): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < plan.length; i++) {
    if (i) await sleep(i * 1200);
    try {
      return await run(plan[i]);
    } catch (err) {
      lastError = err;
      if (!BUSY.test(err instanceof Error ? err.message : String(err))) throw err;
    }
  }
  throw lastError;
}

// Gemini errors that are the user's to fix (bad key, quota) are shown; anything else is generic.
const GEMINI_USER_ERROR = /API key not valid|API_KEY_INVALID|PERMISSION_DENIED|RESOURCE_EXHAUSTED|quota|\b429\b|\b503\b|UNAVAILABLE|overloaded/i;

export function geminiMessage(err: unknown): string | null {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API key not valid|API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) return "Your Gemini API key was rejected. Update it in Settings.";
  if (/RESOURCE_EXHAUSTED|quota|\b429\b/i.test(msg)) return "Your Gemini quota is used up for now. Wait a minute, or check your plan in Google AI Studio.";
  if (/\b503\b|UNAVAILABLE|overloaded|high demand/i.test(msg)) return "Google's Gemini is busy right now. Please try again in a moment.";
  return null;
}

// Records whether this Gemini call ran into the user's quota, for the warning banner in the library.
export function trackGeminiQuota(userId: string, err?: unknown) {
  const hit = !!err && /RESOURCE_EXHAUSTED|quota|\b429\b/i.test(err instanceof Error ? err.message : String(err));
  if (err && !hit) return Promise.resolve();
  return markLimit(userId, "gemini", hit);
}

export function errorResponse(err: unknown) {
  if (err instanceof MissingKeyError) return missingKeyResponse(err);
  if (!(err instanceof AppError) && GEMINI_USER_ERROR.test(err instanceof Error ? err.message : "")) {
    return Response.json({ error: geminiMessage(err) }, { status: 502 });
  }
  return baseErrorResponse(err);
}
