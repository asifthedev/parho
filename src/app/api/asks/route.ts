import { z } from "zod";
import { AppError, errorResponse, imageDataUrl, pageNumber, readBody, sha256 } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { AskRow } from "@/lib/types";

function toRow(a: { id: string; bookHash: string; page: number; mode: string; selection: string; image: string | null; text: string; createdAt: Date }): AskRow {
  return {
    cloudId: a.id,
    bookId: a.bookHash,
    page: a.page,
    mode: a.mode as AskRow["mode"],
    selection: a.selection,
    image: a.image ?? undefined,
    text: a.text,
    createdAt: a.createdAt.getTime(),
  };
}

// Explain / Translate history of one book.
export async function GET(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const bookHash = sha256.safeParse(new URL(req.url).searchParams.get("book"));
    if (!bookHash.success) throw new AppError("Missing book.");
    const asks = await prisma.ask.findMany({ where: { userId, bookHash: bookHash.data }, orderBy: { createdAt: "desc" }, take: 500 });
    return Response.json({ rows: asks.map(toRow) });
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
        // "chat": selection holds the reader's question, text the AI's answer.
        mode: z.enum(["explain", "translate", "chat"]),
        selection: z.string().max(5_000),
        image: imageDataUrl.optional(),
        text: z.string().max(10_000),
        createdAt: z.number().int().positive(),
      }),
    )
    .min(1)
    .max(10),
});

// Saves one or more asks. Returns them with their cloud ids.
export async function POST(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const { rows } = await readBody(req, Rows, 4_000_000);
    const saved = await prisma.$transaction(
      rows.map((r) =>
        prisma.ask.create({
          data: {
            userId,
            bookHash: r.bookId,
            page: r.page,
            mode: r.mode,
            selection: r.selection,
            image: r.image,
            text: r.text,
            createdAt: new Date(Math.min(r.createdAt, Date.now())),
          },
        }),
      ),
    );
    return Response.json({ rows: saved.map(toRow) });
  } catch (err) {
    return errorResponse(err);
  }
}

// Deletes one saved ask (an Explain / Translate selection or a chat message) of this user.
export async function DELETE(req: Request) {
  const userId = await requireUser(req);
  if (userId instanceof Response) return userId;
  try {
    const id = z.string().regex(/^[0-9a-f]{24}$/).safeParse(new URL(req.url).searchParams.get("id"));
    if (!id.success) throw new AppError("Missing id.");
    await prisma.ask.deleteMany({ where: { id: id.data, userId } });
    return Response.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}
