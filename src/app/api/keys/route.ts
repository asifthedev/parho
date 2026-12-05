import { USER_KEYS_ENABLED } from "@/lib/plan-flags";
import { z } from "zod";
import { AppError, errorResponse, readBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { encrypt, hint } from "@/lib/crypto";
import { AGENT_VERSION, createReadingAgent, getUserKeys, voiceToken } from "@/lib/keys";
import { prisma } from "@/lib/prisma";

// What the settings page may know: whether each key is saved, and its last 4 characters. Never the key.
async function status(userId: string) {
  const k = await getUserKeys(userId);
  return { gemini: hint(k.gemini), elevenLabs: hint(k.elevenLabs), agentId: k.agentId };
}

export async function GET(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    return Response.json(await status(userId));
  } catch (err) {
    return errorResponse(err);
  }
}

// A field left out is kept, an empty string removes it, any other value replaces it.
const keyLike = (name: string) =>
  z
    .string()
    .trim()
    .max(200, `${name} is too long`)
    .regex(/^$|^[A-Za-z0-9_\-.]+$/, `This doesn't look like a ${name}. Copy it again, with no spaces.`);
const Body = z.object({
  gemini: keyLike("Gemini key").optional(),
  elevenLabs: keyLike("ElevenLabs key").optional(),
  agentId: z
    .string()
    .trim()
    .max(100)
    .regex(/^$|^agent_[A-Za-z0-9]+$/, "Agent ID should look like agent_…")
    .optional(),
});

async function checkGemini(key: string) {
  const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
    headers: { "x-goog-api-key": key },
  });
  if (!res.ok) throw new AppError("This Gemini API key doesn't work. Copy it again from Google AI Studio.");
}

export async function PUT(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  // Readers' own keys are switched off: everyone uses Parho's keys and the plan limits.
  if (!USER_KEYS_ENABLED) return Response.json({ error: "Adding your own keys is turned off." }, { status: 403 });
  try {
    const body = await readBody(req, Body, 5_000);
    const current = await getUserKeys(userId);
    const data: { gemini?: string | null; elevenLabs?: string | null; elevenLabsAgentId?: string | null; agentVersion?: number | null } = {};

    if (body.gemini !== undefined) {
      if (body.gemini) await checkGemini(body.gemini);
      data.gemini = body.gemini ? encrypt(body.gemini) : null;
    }

    const elevenKey = body.elevenLabs !== undefined ? body.elevenLabs || null : current.elevenLabs;
    let agentId = body.agentId !== undefined ? body.agentId || null : current.agentId;
    if (body.elevenLabs !== undefined) data.elevenLabs = elevenKey ? encrypt(elevenKey) : null;
    if (elevenKey && (body.elevenLabs !== undefined || body.agentId !== undefined)) {
      // No agent given: make one in the user's ElevenLabs account. Then prove the key and agent work together.
      if (!agentId) {
        agentId = await createReadingAgent(elevenKey);
        data.agentVersion = AGENT_VERSION;
      }
      await voiceToken(elevenKey, agentId);
    }
    if (!elevenKey) agentId = null;
    // A different agent gets Parho's settings on its first Talk.
    if (agentId !== current.agentId && data.agentVersion === undefined) data.agentVersion = null;
    data.elevenLabsAgentId = agentId;

    await prisma.userKeys.upsert({ where: { userId }, update: data, create: { userId, ...data } });
    return Response.json(await status(userId));
  } catch (err) {
    return errorResponse(err);
  }
}
