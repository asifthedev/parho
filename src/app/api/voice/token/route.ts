import { AppError } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { startVoiceCall, voiceKeyFor } from "@/lib/billing";
import { errorResponse } from "@/lib/gemini";
import { AGENT_VERSION, MissingKeyError, elevenLabsCredits, markLimit, syncReadingAgent, voiceSignedUrl, voiceToken } from "@/lib/keys";
import { prisma } from "@/lib/prisma";

// Parho's shared agent is synced once per settings version (kept in memory per server instance).
let hostedAgentVersion = 0;

// A one-time credential for a Talk call, on Parho's ElevenLabs key (or the user's own, when allowed).
// ?mode=websocket returns a signed URL instead of a WebRTC token: its audio is captured by screen recorders.
// On Parho's key the answer also has `callId` and `seconds`: the Talk time left this month.
export async function GET(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const websocket = new URL(req.url).searchParams.get("mode") === "websocket";
    const voice = await voiceKeyFor(userId);
    if (!voice) throw new MissingKeyError("elevenLabs");
    const { key, agentId, hosted } = voice;

    // Apply Parho's current agent settings (no greeting, short answers, female voice, language override) once per version.
    if (hosted) {
      if (hostedAgentVersion !== AGENT_VERSION) {
        await syncReadingAgent(key, agentId)
          .then(() => (hostedAgentVersion = AGENT_VERSION))
          .catch((err) => console.error("Agent sync failed", err));
      }
    } else {
      const row = await prisma.userKeys.findUnique({ where: { userId }, select: { agentVersion: true } });
      if (row?.agentVersion !== AGENT_VERSION) {
        await syncReadingAgent(key, agentId)
          .then(() => prisma.userKeys.update({ where: { userId }, data: { agentVersion: AGENT_VERSION } }))
          // A restricted key may not edit agents; the call still works with the agent as it is.
          .catch((err) => console.error("Agent sync failed", err));
      }
    }

    // Stops here when the month's Talk minutes are used up.
    const call = hosted ? await startVoiceCall(userId) : null;

    // Getting a token is free even with no credits left, so check the balance too; otherwise the call would just go silent.
    const [credential, credits] = await Promise.all([
      websocket ? voiceSignedUrl(key, agentId) : voiceToken(key, agentId),
      elevenLabsCredits(key),
    ]);
    if (credits && credits.limit > 0 && credits.used >= credits.limit) {
      throw new AppError(
        hosted
          ? "Talk is busy right now. Please try again a bit later."
          : "Your ElevenLabs credits are used up. Top up or wait for your monthly reset at elevenlabs.io.",
        402,
        { code: "ELEVENLABS_QUOTA" },
      );
    }
    if (!hosted) await markLimit(userId, "elevenLabs", false);
    return Response.json({
      ...(websocket ? { signedUrl: credential } : { token: credential }),
      ...(call ? { callId: call.callId, seconds: call.seconds } : {}),
    });
  } catch (err) {
    if (err instanceof AppError && err.extra.code === "ELEVENLABS_QUOTA") await markLimit(userId, "elevenLabs", true).catch(() => {});
    return errorResponse(err);
  }
}
