import { z } from "zod";
import { readBody } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { period } from "@/lib/billing";
import { decrypt, hint } from "@/lib/crypto";
import { errorResponse } from "@/lib/gemini";
import { LIMITS, signupsOpen } from "@/lib/limits";
import { prisma } from "@/lib/prisma";

// Every user, with how much they use Parho and whether their API keys are set (last 4 characters only).
export async function GET(req: Request) {
  const adminId = await requireAdmin(req);
  if (adminId instanceof Response) return adminId;
  try {
    const [users, books, translations, lastSeen, memberships, months] = await Promise.all([
      prisma.user.findMany({ orderBy: { createdAt: "desc" }, include: { keys: true } }),
      prisma.book.groupBy({ by: ["userId"], _count: { _all: true }, _sum: { size: true } }),
      prisma.translation.groupBy({ by: ["userId"], _count: { _all: true } }),
      prisma.session.groupBy({ by: ["userId"], _max: { updatedAt: true } }),
      prisma.membership.findMany(),
      prisma.usageMonth.findMany({ where: { period: period() } }),
    ]);
    const planOf = new Map(memberships.map((m) => [m.userId, m.plan]));
    const monthPages = new Map(months.map((m) => [m.userId, m.pages]));
    const count = (rows: { userId: string; _count: { _all: number } }[]) => new Map(rows.map((r) => [r.userId, r._count._all]));
    const bookCount = count(books);
    const bytes = new Map(books.map((b) => [b.userId, b._sum.size ?? 0]));
    const total = [...bytes.values()].reduce((a, b) => a + b, 0);
    const pageCount = count(translations);
    const seen = new Map(lastSeen.map((s) => [s.userId, s._max.updatedAt?.getTime() ?? null]));
    const safeHint = (stored: string | null | undefined) => {
      try {
        return stored ? hint(decrypt(stored)) : null;
      } catch {
        return "unreadable";
      }
    };
    return Response.json({
      storage: { used: total, perUser: LIMITS.perUser, closeSignups: LIMITS.closeSignups, hardCap: LIMITS.hardCap, signupOpen: signupsOpen(total) },
      users: users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        image: u.image,
        createdAt: u.createdAt.getTime(),
        lastSeen: seen.get(u.id) ?? null,
        books: bookCount.get(u.id) ?? 0,
        storage: bytes.get(u.id) ?? 0,
        pages: pageCount.get(u.id) ?? 0,
        plan: planOf.get(u.id) ?? "free",
        monthPages: monthPages.get(u.id) ?? 0,
        keys: {
          gemini: safeHint(u.keys?.gemini),
          elevenLabs: safeHint(u.keys?.elevenLabs),
          agentId: u.keys?.elevenLabsAgentId ?? null,
        },
      })),
    });
  } catch (err) {
    return errorResponse(err);
  }
}

const SetPlan = z.object({ userId: z.string().min(1).max(100), plan: z.enum(["free", "reader", "scholar"]) });

// Sets a reader's plan (paid plans are arranged on WhatsApp for now).
export async function PATCH(req: Request) {
  const adminId = await requireAdmin(req);
  if (adminId instanceof Response) return adminId;
  try {
    const { userId, plan } = await readBody(req, SetPlan, 2_000);
    await prisma.membership.upsert({ where: { userId }, update: { plan }, create: { userId, plan } });
    return Response.json({ ok: true, plan });
  } catch (err) {
    return errorResponse(err);
  }
}
