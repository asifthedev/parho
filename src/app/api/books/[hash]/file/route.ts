import { requireUser } from "@/lib/auth";
import { errorResponse } from "@/lib/gemini";
import { prisma } from "@/lib/prisma";
import { downloadUrl } from "@/lib/object-store";

// A short-lived signed URL to download the book's PDF from R2: the user's own copy, or a public book.
export async function GET(req: Request, ctx: RouteContext<"/api/books/[hash]/file">) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const { hash } = await ctx.params;
    const own = await prisma.book.findUnique({ where: { userId_hash: { userId, hash } } });
    const book = own?.uploaded ? own : await prisma.book.findFirst({ where: { hash, public: true, uploaded: true } });
    if (!book) return Response.json({ error: "This book's PDF isn't in the cloud yet." }, { status: 404 });
    return Response.json({ url: await downloadUrl(book.fileKey) });
  } catch (err) {
    return errorResponse(err);
  }
}
