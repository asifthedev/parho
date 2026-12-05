import { z } from "zod";
import { AppError, errorResponse, readBody } from "@/lib/api";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Makes a book public (every signed-in user sees it) or private again.
export async function PATCH(req: Request, ctx: RouteContext<"/api/admin/books/[id]">) {
  const adminId = await requireAdmin(req);
  if (adminId instanceof Response) return adminId;
  try {
    const { id } = await ctx.params;
    const body = await readBody(req, z.object({ public: z.boolean() }), 1_000);
    if (!/^[0-9a-f]{24}$/.test(id)) throw new AppError("Invalid book id.");
    const book = await prisma.book.findUnique({ where: { id } });
    if (!book) return Response.json({ error: "Book not found." }, { status: 404 });
    if (body.public && !book.uploaded) {
      return Response.json({ error: "This book's PDF isn't uploaded yet, so it can't be public." }, { status: 400 });
    }
    await prisma.book.update({ where: { id }, data: { public: body.public } });
    return Response.json({ ok: true, public: body.public });
  } catch (err) {
    return errorResponse(err);
  }
}
