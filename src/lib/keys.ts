import { AGENT_BASE_LANGUAGE, VOICE_LANGUAGES } from "./languages";
import { AppError } from "./api";
import { decrypt } from "./crypto";
import { prisma } from "./prisma";
import { EXPLAIN_TRIGGER, type Json, deepMerge } from "./voice";

export type UserKeys = { gemini: string | null; elevenLabs: string | null; agentId: string | null };

// The signed-in user's API keys, decrypted. Server only.
export async function getUserKeys(userId: string): Promise<UserKeys> {
  const row = await prisma.userKeys.findUnique({ where: { userId } });
  return {
    gemini: row?.gemini ? decrypt(row.gemini) : null,
    elevenLabs: row?.elevenLabs ? decrypt(row.elevenLabs) : null,
    agentId: row?.elevenLabsAgentId ?? null,
  };
}

// Thrown when a feature needs a key the user hasn't added yet. The client shows a link to Settings.
export class MissingKeyError extends AppError {
  constructor(public which: "gemini" | "elevenLabs") {
    super(
      which === "gemini"
        ? "Add your Gemini API key in Settings to translate and explain."
        : "Add your ElevenLabs API key in Settings to use Talk.",
      400,
      { code: "MISSING_KEY", key: which },
    );
  }
}

export function missingKeyResponse(err: MissingKeyError) {
  return Response.json({ error: err.message, code: "MISSING_KEY", key: err.which }, { status: 400 });
}

// ---------- ElevenLabs ----------

const ELEVEN = "https://api.elevenlabs.io/v1";

async function eleven<T>(apiKey: string, path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(ELEVEN + path, {
    ...init,
    headers: { "xi-api-key": apiKey, "Content-Type": "application/json", ...init?.headers },
  });
  const json = (await res.json().catch(() => ({}))) as T & { detail?: { message?: string; status?: string } | string };
  if (!res.ok) {
    const detail = typeof json.detail === "string" ? json.detail : json.detail?.message;
    const status = typeof json.detail === "object" ? json.detail?.status : undefined;
    if (status === "quota_exceeded" || /quota|credits|exceeds your/i.test(detail ?? "")) {
      throw new AppError("Your ElevenLabs credits are used up. Top up or wait for your monthly reset at elevenlabs.io.", 402, {
        code: "ELEVENLABS_QUOTA",
      });
    }
    if (res.status === 401) throw new AppError("ElevenLabs rejected this API key. Copy it again from elevenlabs.io.");
    if (res.status === 404) throw new AppError("ElevenLabs couldn't find this agent in your account. Check the Agent ID.");
    throw new AppError(`ElevenLabs: ${(detail ?? `error ${res.status}`).slice(0, 200)}`, 502);
  }
  return json;
}

// Credits used this month on the user's ElevenLabs plan. null if the key may not read it (a restricted key).
export async function elevenLabsCredits(apiKey: string): Promise<{ used: number; limit: number; resetsAt: number | null } | null> {
  try {
    const s = await eleven<{ character_count: number; character_limit: number; next_character_count_reset_unix?: number }>(
      apiKey,
      "/user/subscription",
    );
    return { used: s.character_count, limit: s.character_limit, resetsAt: s.next_character_count_reset_unix ? s.next_character_count_reset_unix * 1000 : null };
  } catch {
    return null;
  }
}

// Remembers that a provider said the user's quota ran out (or clears it after a success), for the warning banner.
export async function markLimit(userId: string, which: "gemini" | "elevenLabs", hit: boolean) {
  const field = which === "gemini" ? "geminiLimitAt" : "elevenLabsLimitAt";
  await prisma.userKeys
    .updateMany({ where: { userId, ...(hit ? {} : { [field]: { not: null } }) }, data: { [field]: hit ? new Date() : null } })
    .catch(() => {});
}

// A short-lived token so the browser can start a voice call without ever seeing the API key.
// WebRTC: lowest delay. The signed URL (WebSocket) plays audio in a way screen recorders like Loom always capture.
export async function voiceToken(apiKey: string, agentId: string) {
  const { token } = await eleven<{ token: string }>(apiKey, `/convai/conversation/token?agent_id=${encodeURIComponent(agentId)}`);
  return token;
}

export async function voiceSignedUrl(apiKey: string, agentId: string) {
  const { signed_url } = await eleven<{ signed_url: string }>(
    apiKey,
    `/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`,
  );
  return signed_url;
}

// Bump when the agent settings below change; each user's agent is updated once on their next Talk.
export const AGENT_VERSION = 3;

// Female voices, best first: "Anjali" (soft Hindi, suits Roman Urdu) when the account has it,
// else "Sarah", a premade voice every ElevenLabs account has. ElevenLabs' own default ("Eric") is male.
const PREFERRED_FEMALE_VOICES = ["gHu9GtaHOXcSqFTK06ux", "EXAVITQu4vr4xnSDxMaL"];
const FALLBACK_FEMALE_VOICE = "EXAVITQu4vr4xnSDxMaL";

async function isFemaleVoice(apiKey: string, voiceId: string | undefined) {
  if (!voiceId) return false;
  try {
    const v = await eleven<{ labels?: { gender?: string } }>(apiKey, `/voices/${encodeURIComponent(voiceId)}`);
    return v.labels?.gender?.toLowerCase() === "female";
  } catch {
    return false;
  }
}

// Keeps the agent's voice if it's already female; otherwise the first preferred voice this account can use.
async function femaleVoiceFor(apiKey: string, current: string | undefined) {
  if (await isFemaleVoice(apiKey, current)) return current!;
  for (const id of PREFERRED_FEMALE_VOICES) if (await isFemaleVoice(apiKey, id)) return id;
  return FALLBACK_FEMALE_VOICE;
}

const AGENT_PROMPT = `You are Parho Reading Buddy, a voice tutor for a Pakistani reader of an English book.
Book: {{book_title}}, page {{page_number}}.
Selected text: "{{selected_text}}"
Page around it (context only): {{page_text}}

The call starts with the message "${EXPLAIN_TRIGGER}". Answer it at once: say what the selected text means in 1 or 2 short sentences. No greeting, no "sure", no question about what they want.
After that, answer each question in at most 2 short sentences. Be concise and to the point. No filler, no repeating the question, no long examples unless asked.
If the reader just says ok or thanks, reply in a few words.
Always speak {{reply_language}}, whatever language the reader speaks.`;

// The parts of the agent Parho controls. Everything else in the user's agent is left as it is.
const agentSettings = (voiceId: string) => ({
  agent: {
    first_message: "",
    prompt: { prompt: AGENT_PROMPT },
    dynamic_variables: { dynamic_variable_placeholders: { reply_language: VOICE_LANGUAGES[0].speak } },
  },
  tts: { voice_id: voiceId },
});

// Lets a call pick its own language (the reader's voice language) when it starts.
const platformSettings = { overrides: { conversation_config_override: { agent: { language: true } } } };


// Applies Parho's settings (no greeting, short answers, female voice) to the user's agent, keeping the rest.
export async function syncReadingAgent(apiKey: string, agentId: string) {
  const current = await eleven<{ conversation_config?: Json & { tts?: { voice_id?: string } }; platform_settings?: Json }>(
    apiKey,
    `/convai/agents/${encodeURIComponent(agentId)}`,
  );
  const voice = await femaleVoiceFor(apiKey, current.conversation_config?.tts?.voice_id);
  await eleven(apiKey, `/convai/agents/${encodeURIComponent(agentId)}`, {
    method: "PATCH",
    body: JSON.stringify({
      conversation_config: deepMerge(current.conversation_config ?? {}, agentSettings(voice)),
      platform_settings: deepMerge(current.platform_settings ?? {}, platformSettings),
    }),
  });
}

// Creates the reading-buddy agent in the user's own ElevenLabs account.
export async function createReadingAgent(apiKey: string) {
  const voice = await femaleVoiceFor(apiKey, undefined);
  const { agent_id } = await eleven<{ agent_id: string }>(apiKey, "/convai/agents/create", {
    method: "POST",
    body: JSON.stringify({
      name: "Parho Reading Buddy",
      conversation_config: deepMerge(
        {
          agent: {
            // Hindi speech recognition and voices handle spoken Urdu best.
            language: AGENT_BASE_LANGUAGE,
            dynamic_variables: {
              dynamic_variable_placeholders: { book_title: "", page_number: 1, selected_text: "", page_text: "", reply_language: VOICE_LANGUAGES[0].speak },
            },
          },
        },
        agentSettings(voice),
      ),
      platform_settings: platformSettings,
    }),
  });
  return agent_id;
}
