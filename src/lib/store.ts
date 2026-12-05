import type { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import type { TranslationRow } from "./types";

export async function saveTranslation(userId: string, r: Omit<TranslationRow, "createdAt"> & { createdAt?: number }) {
  const fields = {
    data: r.data as unknown as Prisma.InputJsonValue,
    model: r.model,
    lang: r.lang ?? null,
    review: r.review ?? undefined,
    v: r.v ?? 0,
    createdAt: r.createdAt ? new Date(r.createdAt) : new Date(),
  };
  await prisma.translation.upsert({
    where: { userId_bookHash_page: { userId, bookHash: r.bookId, page: r.page } },
    update: fields,
    create: { userId, bookHash: r.bookId, page: r.page, ...fields },
  });
}
