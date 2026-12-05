import { z } from "zod";
import { AppError, errorResponse, pageNumber, pageTranslation, readBody, sha256 } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { saveTranslation } from "@/lib/store";
import type { PageTranslation, TranslationRow } from "@/lib/types";
import { LANG_IDS } from "@/lib/languages";

// All saved translations of one book.
export async function GET(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const bookHash = sha256.safeParse(new URL(req.url).searchParams.get("book"));
    if (!bookHash.success) throw new AppError("Missing book.");
    const rows = await prisma.translation.findMany({ where: { userId, bookHash: bookHash.data } });
    const out: TranslationRow[] = rows.map((r) => ({
      bookId: r.bookHash,
      page: r.page,
      data: r.data as unknown as PageTranslation,
      model: r.model,
      lang: r.lang ?? undefined,
      review: (r.review as TranslationRow["review"]) ?? undefined,
      createdAt: r.createdAt.getTime(),
      v: r.v,
    }));
    return Response.json({ rows: out });
  } catch (err) {
    return errorResponse(err);
  }
}

const Rows = z.object({
  rows: z
    .array(
      z.object({
        bookId: sha256,
        page: pageNumber,
        data: pageTranslation,
        model: z.string().max(100),
        lang: z.enum(LANG_IDS).optional(),
        review: z.object({ model: z.string().max(100), issues: z.number().int().min(0).max(1000) }).optional(),
        v: z.number().int().min(0).max(1000).optional(),
        createdAt: z.number().int().positive().optional(),
      }),
    )
    .max(50),
});

// Uploads translations made before cloud sync (the one-time upload of the local library).
export async function POST(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const { rows } = await readBody(req, Rows, 4_000_000);
    for (const r of rows) await saveTranslation(userId, r);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
