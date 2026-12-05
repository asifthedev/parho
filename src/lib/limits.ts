// Storage limits, kept as pure functions so they can be unit tested.
// Cloudflare R2's free tier is 10 GB; Parho stops before reaching it so the owner is never charged.

const MB = 1024 * 1024;
const GB = 1024 * MB;

const num = (v: string | undefined, fallback: number) => (v && Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : fallback);

export const LIMITS = {
  // Each user's PDFs together.
  perUser: num(process.env.STORAGE_USER_LIMIT_MB, 100) * MB,
  // New users can't sign up once all PDFs together reach this.
  closeSignups: num(process.env.STORAGE_SIGNUP_CLOSE_GB, 9) * GB,
  // No upload at all may push the total past this.
  hardCap: num(process.env.STORAGE_HARD_CAP_GB, 9.5) * GB,
};

export type Limits = typeof LIMITS;

// "100 MB", "96.7 MB", "3.3 MB", "0 KB": one decimal, dropped when it's .0.
export function formatBytes(bytes: number) {
  const fmt = (n: number, digits: number) => n.toFixed(digits).replace(/\.0+$/, "");
  if (bytes >= GB) return `${fmt(bytes / GB, 2)} GB`;
  if (bytes >= MB) return `${fmt(bytes / MB, 1)} MB`;
  const kb = Math.max(0, bytes / 1024);
  return `${kb < 10 ? fmt(kb, 1) : Math.round(kb)} KB`;
}

export type UploadDecision = { ok: true } | { ok: false; reason: "user_full" | "app_full"; message: string };

// Can this user add a PDF of `size` bytes?
export function decideUpload(userUsed: number, total: number, size: number, limits: Limits = LIMITS): UploadDecision {
  if (total + size > limits.hardCap) {
    return {
      ok: false,
      reason: "app_full",
      message: "We're getting a lot of traffic and are running low on resources, so uploads are paused for now. Please try again later.",
    };
  }
  if (userUsed + size > limits.perUser) {
    const left = Math.max(0, limits.perUser - userUsed);
    return {
      ok: false,
      reason: "user_full",
      message: `This book needs ${formatBytes(size)}, but you have ${formatBytes(left)} of your ${formatBytes(limits.perUser)} left. Delete an old book to make room.`,
    };
  }
  return { ok: true };
}

export function signupsOpen(total: number, limits: Limits = LIMITS) {
  return total < limits.closeSignups;
}

// Share of a limit used, 0..1, for warnings.
export function usedShare(used: number, limit: number) {
  return limit > 0 ? Math.min(1, used / limit) : 0;
}
