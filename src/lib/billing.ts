// Plans, monthly usage and limits. Server only.
// Parho pays for Gemini and ElevenLabs with its own keys; each plan allows so many pages and Talk minutes a month.

import { AppError } from "./api";
import { createReadingAgent, getUserKeys } from "./keys";
import { LIMITS } from "./limits";
import { BILLING_ENABLED, USER_KEYS_ENABLED } from "./plan-flags";
import { type Plan, planById } from "./plans";
import { prisma } from "./prisma";

export { BILLING_ENABLED, USER_KEYS_ENABLED };

// With billing off (self-hosting), every reader gets this: no page or Talk limits, storage from STORAGE_USER_LIMIT_MB.
const UNLIMITED: Plan = {
  ...planById("free"),
  name: "Unlimited",
  pages: null,
  asks: null,
  voiceMinutes: null,
  storageMb: Math.round(LIMITS.perUser / 1024 / 1024),
};

// "2026-11": usage resets on the 1st of each month (UTC).
export const period = (d = new Date()) => d.toISOString().slice(0, 7);
const monthStart = (d = new Date()) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));

export async function getPlan(userId: string): Promise<Plan> {
  if (!BILLING_ENABLED) return UNLIMITED;
  const row = await prisma.membership.findUnique({ where: { userId } });
  return planById(row?.plan);
}

export type Usage = {
  plan: Plan["id"];
  pages: { used: number; limit: number | null };
  voiceSeconds: { used: number; limit: number | null };
  storageMb: number;
};

// A call counts its granted seconds until its real length is known.
async function voiceSecondsUsed(userId: string) {
  const calls = await prisma.voiceCall.findMany({ where: { userId, createdAt: { gte: monthStart() } }, select: { granted: true, seconds: true } });
  return calls.reduce((sum, c) => sum + (c.seconds ?? c.granted), 0);
}

export async function getUsage(userId: string): Promise<Usage> {
  const [plan, month, voice] = await Promise.all([
    getPlan(userId),
    prisma.usageMonth.findUnique({ where: { userId_period: { userId, period: period() } } }),
    voiceSecondsUsed(userId),
  ]);
  return {
    plan: plan.id,
    pages: { used: month?.pages ?? 0, limit: plan.pages },
    voiceSeconds: { used: voice, limit: plan.voiceMinutes == null ? null : plan.voiceMinutes * 60 },
    storageMb: plan.storageMb,
  };
}

// Thrown when the month's allowance is used up; the browser shows the upgrade dialog.
export class PlanLimitError extends AppError {
  constructor(what: "pages" | "voice", plan: Plan) {
    super(
      what === "pages"
        ? `You've used the ${plan.pages} translated pages of the ${plan.name} plan this month. Upgrade to keep reading.`
        : `You've used the ${plan.voiceMinutes} minutes of Talk of the ${plan.name} plan this month. Upgrade to keep talking.`,
      402,
      { code: "PLAN_LIMIT", what, plan: plan.id },
    );
  }
}

// ---------- Which keys pay for a request ----------

export type GeminiKey = { key: string; hosted: boolean };

// The user's own key only when user keys are switched on and they saved one; otherwise Parho's key.
export async function geminiKeyFor(userId: string): Promise<GeminiKey> {
  if (USER_KEYS_ENABLED) {
    const { gemini } = await getUserKeys(userId);
    if (gemini) return { key: gemini, hosted: false };
  }
  const key = process.env.PARHO_GEMINI_API_KEY;
  if (!key) throw new AppError("Translation is not set up yet. Please try again later.", 503);
  return { key, hosted: true };
}

export type VoiceKey = { key: string; agentId: string; hosted: boolean };

export async function voiceKeyFor(userId: string): Promise<VoiceKey | null> {
  if (USER_KEYS_ENABLED) {
    const { elevenLabs, agentId } = await getUserKeys(userId);
    if (elevenLabs && agentId) return { key: elevenLabs, agentId, hosted: false };
  }
  const key = process.env.PARHO_ELEVENLABS_API_KEY;
  if (!key) return null;
  return { key, agentId: process.env.PARHO_ELEVENLABS_AGENT_ID || (await hostedAgentId(key)), hosted: true };
}

// With only PARHO_ELEVENLABS_API_KEY set, Parho creates its reading agent once and remembers its id.
let creatingAgent: Promise<string> | null = null;
async function hostedAgentId(key: string): Promise<string> {
  const saved = await prisma.appSetting.findUnique({ where: { key: "elevenlabs_agent_id" } });
  if (saved) return saved.value;
  creatingAgent ??= createReadingAgent(key).then(async (id) => {
    await prisma.appSetting.upsert({ where: { key: "elevenlabs_agent_id" }, update: { value: id }, create: { key: "elevenlabs_agent_id", value: id } });
    console.info(`parho: created the ElevenLabs agent ${id} for Talk`);
    return id;
  });
  try {
    return await creatingAgent;
  } finally {
    creatingAgent = null;
  }
}

// ---------- Pages ----------

export async function assertCanTranslate(userId: string) {
  const [plan, usage] = await Promise.all([getPlan(userId), getUsage(userId)]);
  if (plan.pages != null && usage.pages.used >= plan.pages) throw new PlanLimitError("pages", plan);
}

export async function countPage(userId: string) {
  await prisma.usageMonth.upsert({
    where: { userId_period: { userId, period: period() } },
    update: { pages: { increment: 1 } },
    create: { userId, period: period(), pages: 1 },
  });
}

// ---------- Talk ----------

// Starts a call: grants the seconds left this month (the browser ends the call when they run out).
export async function startVoiceCall(userId: string): Promise<{ callId: string; seconds: number | null }> {
  const usage = await getUsage(userId);
  const limit = usage.voiceSeconds.limit;
  if (limit == null) {
    const call = await prisma.voiceCall.create({ data: { userId, granted: 0 } });
    return { callId: call.id, seconds: null };
  }
  const left = limit - usage.voiceSeconds.used;
  if (left < 5) throw new PlanLimitError("voice", await getPlan(userId));
  const call = await prisma.voiceCall.create({ data: { userId, granted: left } });
  return { callId: call.id, seconds: left };
}

// Ends a call: counts its real length from ElevenLabs, never more than was granted.
export async function finishVoiceCall(userId: string, callId: string, conversationId: string | null, apiKey: string) {
  const call = await prisma.voiceCall.findFirst({ where: { id: callId, userId } });
  if (!call || call.seconds != null) return;
  let seconds: number | null = null;
  if (conversationId) {
    // ElevenLabs may need a moment to finish the record; try a few times.
    for (let i = 0; i < 3 && seconds == null; i++) {
      const res = await fetch(`https://api.elevenlabs.io/v1/convai/conversations/${encodeURIComponent(conversationId)}`, {
        headers: { "xi-api-key": apiKey },
      }).catch(() => null);
      if (res?.ok) {
        const json = (await res.json()) as { metadata?: { call_duration_secs?: number } };
        if (typeof json.metadata?.call_duration_secs === "number") seconds = Math.ceil(json.metadata.call_duration_secs);
      }
      if (seconds == null) await new Promise((r) => setTimeout(r, 1500));
    }
  }
  // Unknown length: keep counting the granted seconds.
  if (seconds == null) return;
  await prisma.voiceCall.update({
    where: { id: call.id },
    data: { seconds: call.granted > 0 ? Math.min(seconds, call.granted) : seconds, conversationId },
  });
}
