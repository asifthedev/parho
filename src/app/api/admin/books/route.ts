import { requireAdmin } from "@/lib/auth";
import { errorResponse } from "@/lib/gemini";
import { prisma } from "@/lib/prisma";

// Every book of every user, for the admin dashboard.
export async function GET(req: Request) {
  const adminId = await requireAdmin(req);
  if (adminId instanceof Response) return adminId;
  try {
    const books = await prisma.book.findMany({
      orderBy: { addedAt: "desc" },
      include: { user: { select: { email: true, name: true } } },
    });
    return Response.json({
      books: books.map((b) => ({
        id: b.id,
        hash: b.hash,
        title: b.title,
        numPages: b.numPages,
        size: b.size,
        uploaded: b.uploaded,
        public: b.public,
        addedAt: b.addedAt.getTime(),
        owner: { email: b.user.email, name: b.user.name },
      })),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
