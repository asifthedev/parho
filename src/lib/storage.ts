import { AppError } from "./api";
import { LIMITS, decideUpload, signupsOpen } from "./limits";
import { getPlan } from "./billing";
import { prisma } from "./prisma";

// Server side of the storage limits: how much is stored, and whether more may be added.
// Books count from the moment they are registered, so parallel uploads can't slip past the limit.

export async function userStorage(userId: string) {
  const r = await prisma.book.aggregate({ where: { userId }, _sum: { size: true } });
  return r._sum.size ?? 0;
}

export async function totalStorage() {
  const r = await prisma.book.aggregate({ _sum: { size: true } });
  return r._sum.size ?? 0;
}

// Each reader's library limit comes from their plan (Free: 100 MB).
export async function userStorageLimit(userId: string) {
  return (await getPlan(userId)).storageMb * 1024 * 1024;
}

export async function assertCanUpload(userId: string, size: number) {
  const [used, total, perUser] = await Promise.all([userStorage(userId), totalStorage(), userStorageLimit(userId)]);
  const decision = decideUpload(used, total, size, { ...LIMITS, perUser });
  if (!decision.ok) throw new AppError(decision.message, 413, { code: decision.reason === "user_full" ? "STORAGE_FULL" : "APP_FULL" });
}

export async function canSignUp() {
  return signupsOpen(await totalStorage());
}

export function developerContact() {
  return process.env.NEXT_PUBLIC_DEVELOPER_CONTACT ?? "";
}

export const SIGNUP_CLOSED_MESSAGE =
  "We're getting a lot of traffic right now and are running low on resources, so we can't register new users at the moment.";

export { LIMITS };
