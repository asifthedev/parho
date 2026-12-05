import { errorResponse } from "@/lib/api";
import { auth, isAdminEmail } from "@/lib/auth";
import { hint } from "@/lib/crypto";
import { getUserKeys } from "@/lib/keys";

// Everything the app needs at start in one round trip: admin or not, and which API keys are saved.
export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  if (!session) return Response.json({ error: "Please sign in." }, { status: 401 });
  try {
    const k = await getUserKeys(session.user.id);
    return Response.json({
      isAdmin: isAdminEmail(session.user.email, session.user.emailVerified),
      keys: { gemini: hint(k.gemini), elevenLabs: hint(k.elevenLabs), agentId: k.agentId },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
