import { beforeAll, describe, expect, it } from "vitest";
import { decrypt, encrypt, hint } from "@/lib/crypto";

beforeAll(() => {
  process.env.KEYS_SECRET = "test-secret-for-unit-tests";
});

describe("API key encryption", () => {
  it("round-trips a key", () => {
    const key = "AIzaSyD-example_key.123";
    expect(decrypt(encrypt(key))).toBe(key);
  });

  it("never stores the key in plain text and uses a fresh IV every time", () => {
    const key = "sk_abcdef0123456789";
    const a = encrypt(key);
    const b = encrypt(key);
    expect(a).not.toContain(key);
    expect(a).not.toBe(b);
    expect(a.startsWith("v1:")).toBe(true);
  });

  it("detects tampering", () => {
    const stored = encrypt("AIzaSyTEST");
    const raw = Buffer.from(stored.slice(3), "base64");
    raw[raw.length - 1] ^= 1;
    expect(() => decrypt("v1:" + raw.toString("base64"))).toThrow();
  });

  it("can't be read with a different secret", () => {
    const stored = encrypt("AIzaSyTEST");
    process.env.KEYS_SECRET = "another-secret";
    expect(() => decrypt(stored)).toThrow();
    process.env.KEYS_SECRET = "test-secret-for-unit-tests";
  });

  it("fails loudly without a secret", () => {
    const saved = process.env.KEYS_SECRET;
    delete process.env.KEYS_SECRET;
    expect(() => encrypt("x")).toThrow(/KEYS_SECRET/);
    process.env.KEYS_SECRET = saved;
  });
});

describe("hint", () => {
  it("shows only the last 4 characters", () => {
    expect(hint("AIzaSyABCDwxyz")).toBe("…wxyz");
    expect(hint(null)).toBeNull();
  });
});
