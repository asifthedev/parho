import { z } from "zod";
import { errorResponse, readBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { finishVoiceCall, getUsage, voiceKeyFor } from "@/lib/billing";

const Body = z.object({
  callId: z.string().regex(/^[a-f0-9]{24}$/),
  // ElevenLabs' id of the call, so the server reads its real length.
  conversationId: z.string().max(200).regex(/^[\w-]+$/).nullable().optional(),
});

// The browser reports a finished Talk call; the server counts its real length and returns the month's usage.
export async function POST(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const { callId, conversationId } = await readBody(req, Body, 10_000);
    const voice = await voiceKeyFor(userId);
    if (voice?.hosted) await finishVoiceCall(userId, callId, conversationId ?? null, voice.key);
    return Response.json(await getUsage(userId));
  } catch (err) {
    return errorResponse(err);
  }
}
