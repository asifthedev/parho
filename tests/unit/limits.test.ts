import { describe, expect, it } from "vitest";
import { decideUpload, formatBytes, signupsOpen, usedShare } from "@/lib/limits";

const MB = 1024 * 1024;
const GB = 1024 * MB;
const limits = { perUser: 100 * MB, closeSignups: 9 * GB, hardCap: 9.5 * GB };

describe("decideUpload", () => {
  it("allows a book that fits", () => {
    expect(decideUpload(20 * MB, 1 * GB, 30 * MB, limits)).toEqual({ ok: true });
  });

  it("allows filling the limit exactly", () => {
    expect(decideUpload(70 * MB, 1 * GB, 30 * MB, limits).ok).toBe(true);
  });

  it("refuses a book that would pass the user's 100 MB and says how much is left", () => {
    const d = decideUpload(90 * MB, 1 * GB, 20 * MB, limits);
    expect(d).toMatchObject({ ok: false, reason: "user_full" });
    expect(!d.ok && d.message).toMatch(/10 MB of your 100 MB left/);
    expect(!d.ok && d.message).toMatch(/Delete an old book/);
  });

  it("refuses any upload that would pass the app-wide cap, even for a user with room", () => {
    const d = decideUpload(0, 9.5 * GB - 5 * MB, 10 * MB, limits);
    expect(d).toMatchObject({ ok: false, reason: "app_full" });
    expect(!d.ok && d.message).toMatch(/a lot of traffic/);
    expect(!d.ok && d.message).not.toMatch(/storage is full|Cloudflare/i);
  });
});

describe("signupsOpen", () => {
  it("closes sign-ups at the threshold", () => {
    expect(signupsOpen(8.99 * GB, limits)).toBe(true);
    expect(signupsOpen(9 * GB, limits)).toBe(false);
  });
});

describe("helpers", () => {
  it("formats sizes", () => {
    expect(formatBytes(512)).toBe("0.5 KB");
    expect(formatBytes(0)).toBe("0 KB");
    expect(formatBytes(50 * 1024)).toBe("50 KB");
    expect(formatBytes(15.5 * MB)).toBe("15.5 MB");
    expect(formatBytes(100 * MB)).toBe("100 MB");
    expect(formatBytes(9.5 * GB)).toBe("9.50 GB");
  });

  it("clamps the used share", () => {
    expect(usedShare(150, 100)).toBe(1);
    expect(usedShare(0, 0)).toBe(0);
    expect(usedShare(80, 100)).toBe(0.8);
  });
});
