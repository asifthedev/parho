import { z } from "zod";
import { AppError, errorResponse, imageDataUrl, pageNumber, readBody, sha256 } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

// Voice (Talk) calls of one book, newest first.
export async function GET(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const bookHash = sha256.safeParse(new URL(req.url).searchParams.get("book"));
    if (!bookHash.success) throw new AppError("Missing book.");
    const conversations = await prisma.conversation.findMany({
      where: { userId, bookHash: bookHash.data },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return Response.json({ conversations });
  } catch (err) {
    return errorResponse(err);
  }
}

const Call = z.object({
  bookId: sha256,
  page: pageNumber,
  selection: z.string().max(5_000),
  image: imageDataUrl.optional(),
  messages: z
    .array(z.object({ role: z.enum(["user", "agent"]), text: z.string().max(5_000), interrupted: z.boolean().optional() }))
    .max(300),
});

// Saves the transcript of a finished Talk call.
export async function POST(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const body = await readBody(req, Call, 3_000_000);
    const messages = body.messages
      .filter((m) => m.text.trim())
      .map((m) => ({ role: m.role, text: m.text, interrupted: !!m.interrupted }));
    if (messages.length === 0) return Response.json({ ok: true });
    const conversation = await prisma.conversation.create({
      data: { userId, bookHash: body.bookId, page: body.page, selection: body.selection, image: body.image, messages },
    });
    return Response.json({ id: conversation.id });
  } catch (err) {
    return errorResponse(err);
  }
}
