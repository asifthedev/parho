import { errorResponse } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { elevenLabsCredits, getUserKeys } from "@/lib/keys";
import { prisma } from "@/lib/prisma";
import { USER_KEYS_ENABLED, getUsage } from "@/lib/billing";
import { userStorage, userStorageLimit } from "@/lib/storage";

// The signed-in user's storage and API credit status, for the warnings in the library.
// Gemini has no API for remaining quota, so we can only report when Google last said it ran out.
export async function GET(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const [used, limit, plan, keys, row] = await Promise.all([
      userStorage(userId),
      userStorageLimit(userId),
      getUsage(userId),
      getUserKeys(userId),
      prisma.userKeys.findUnique({ where: { userId }, select: { geminiLimitAt: true, elevenLabsLimitAt: true } }),
    ]);
    // With readers' own keys switched off, their old saved keys don't matter: no key warnings.
    if (!USER_KEYS_ENABLED) {
      keys.gemini = null;
      keys.elevenLabs = null;
    }
    const credits = keys.elevenLabs ? await elevenLabsCredits(keys.elevenLabs) : null;
    // Only a recent "ran out" is worth a warning; quotas reset daily or monthly.
    const recent = (d: Date | null | undefined) => (d && Date.now() - d.getTime() < 24 * 60 * 60 * 1000 ? d.getTime() : null);
    return Response.json({
      storage: { used, limit },
      plan,
      gemini: { set: !!keys.gemini, limitHitAt: keys.gemini ? recent(row?.geminiLimitAt) : null },
      elevenLabs: { set: !!keys.elevenLabs, limitHitAt: keys.elevenLabs ? recent(row?.elevenLabsLimitAt) : null, credits },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
