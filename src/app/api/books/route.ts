import { z } from "zod";
import { AppError, errorResponse, pageNumber, readBody, sha256 } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { MAX_PDF_BYTES, bookKey, uploadUrl } from "@/lib/object-store";
import { assertCanUpload } from "@/lib/storage";
import type { CloudBook } from "@/lib/types";

function toCloud(b: { hash: string; title: string; numPages: number; lastPage: number; uploaded: boolean; addedAt: Date; openedAt: Date }): CloudBook {
  return {
    id: b.hash,
    title: b.title,
    numPages: b.numPages,
    lastPage: b.lastPage,
    uploaded: b.uploaded,
    addedAt: b.addedAt.getTime(),
    openedAt: b.openedAt.getTime(),
  };
}

export async function GET(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const [books, shared, counts] = await Promise.all([
      prisma.book.findMany({ where: { userId }, orderBy: { openedAt: "desc" } }),
      prisma.book.findMany({ where: { public: true, uploaded: true, userId: { not: userId } }, orderBy: { addedAt: "desc" } }),
      prisma.translation.groupBy({ by: ["bookHash"], where: { userId }, _count: { _all: true } }),
    ]);
    const translated = new Map(counts.map((c) => [c.bookHash, c._count._all]));
    const own = new Set(books.map((b) => b.hash));
    // Public books from other users, once per PDF. Reading progress for these stays on the device.
    const publicBooks = [...new Map(shared.filter((b) => !own.has(b.hash)).map((b) => [b.hash, b])).values()].map((b) => ({
      ...toCloud(b),
      lastPage: 1,
      shared: true,
      translated: translated.get(b.hash) ?? 0,
    }));
    return Response.json({
      books: books.map((b) => ({ ...toCloud(b), public: b.public, translated: translated.get(b.hash) ?? 0 })),
      publicBooks,
    });
  } catch (err) {
    return errorResponse(err);
  }
}

const NewBook = z.object({
  id: sha256,
  title: z.string().trim().min(1).max(300),
  size: z.number().int().positive(),
  numPages: z.number().int().min(0).max(100_000).optional(),
  lastPage: pageNumber.optional(),
  addedAt: z.number().int().positive().optional(),
});

// Registers a book and returns a signed URL to upload its PDF to R2 (null if it is already there).
export async function POST(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const body = await readBody(req, NewBook, 10_000);
    if (body.size > MAX_PDF_BYTES) throw new AppError("This PDF is too big (max 200 MB).", 413);
    const fileKey = bookKey(userId, body.id);
    // A book already registered (a retry, or another device) is already counted.
    const known = await prisma.book.findUnique({ where: { userId_hash: { userId, hash: body.id } }, select: { id: true } });
    if (!known) await assertCanUpload(userId, body.size);
    const book = await prisma.book.upsert({
      where: { userId_hash: { userId, hash: body.id } },
      update: { openedAt: new Date() },
      create: {
        userId,
        hash: body.id,
        title: body.title,
        size: body.size,
        fileKey,
        numPages: body.numPages ?? 0,
        lastPage: body.lastPage ?? 1,
        addedAt: body.addedAt ? new Date(Math.min(body.addedAt, Date.now())) : undefined,
      },
    });
    // A retry after a failed upload must use the size first registered, which is what R2 will accept.
    return Response.json({ book: toCloud(book), uploadUrl: book.uploaded ? null : await uploadUrl(fileKey, book.size) });
  } catch (err) {
    return errorResponse(err);
  }
}
