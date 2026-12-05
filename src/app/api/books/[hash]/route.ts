import { z } from "zod";
import { AppError, errorResponse, pageNumber, readBody } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { deleteObject, verifyUpload } from "@/lib/object-store";

// Deletes the user's book: the PDF in R2, its translations, Explain history and voice calls.
// Frees the book's space in the user's storage limit.
export async function DELETE(req: Request, ctx: RouteContext<"/api/books/[hash]">) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const { hash } = await ctx.params;
    const book = await prisma.book.findUnique({ where: { userId_hash: { userId, hash } } });
    if (!book) throw new AppError("Book not found.", 404);
    // Remove the file first: a leftover database row is harmless, a leftover file costs storage.
    await deleteObject(book.fileKey);
    const where = { userId, bookHash: hash };
    await prisma.$transaction([
      prisma.translation.deleteMany({ where }),
      prisma.ask.deleteMany({ where }),
      prisma.conversation.deleteMany({ where }),
      prisma.book.delete({ where: { id: book.id } }),
    ]);
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}

// Checking a large upload reads it back from R2.
export const maxDuration = 60;

const Patch = z.object({
  lastPage: pageNumber.optional(),
  numPages: z.number().int().min(0).max(100_000).optional(),
  opened: z.boolean().optional(),
  uploaded: z.literal(true).optional(),
  // Renaming from the library.
  title: z.string().trim().min(1, "The title can't be empty").max(300).optional(),
});

export async function PATCH(req: Request, ctx: RouteContext<"/api/books/[hash]">) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const { hash } = await ctx.params;
    const body = await readBody(req, Patch, 2_000);
    const book = await prisma.book.findUnique({ where: { userId_hash: { userId, hash } } });
    if (!book) throw new AppError("Book not found.", 404);
    // Only trust "uploaded" after reading the file back: it must exist, be a PDF, and match its SHA-256.
    if (body.uploaded && !book.uploaded && !(await verifyUpload(book.fileKey, book.hash))) {
      // Free the space it was holding in the user's limit.
      await prisma.book.delete({ where: { id: book.id } });
      throw new AppError("The uploaded file doesn't match this PDF. Please add the book again.", 422);
    }
    await prisma.book.update({
      where: { id: book.id },
      data: {
        ...(body.lastPage !== undefined && { lastPage: body.lastPage }),
        ...(body.numPages !== undefined && { numPages: body.numPages }),
        ...(body.opened && { openedAt: new Date() }),
        ...(body.uploaded && { uploaded: true }),
        ...(body.title && { title: body.title }),
      },
    });
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
