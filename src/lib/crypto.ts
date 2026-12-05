import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Encrypts users' API keys before they are stored in MongoDB. Format: "v1:" + base64(iv | tag | ciphertext).

function key(): Buffer {
  const secret = process.env.KEYS_SECRET;
  if (!secret) throw new Error("KEYS_SECRET is missing. Add it to .env.local and restart the dev server.");
  return createHash("sha256").update(secret).digest();
}

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return "v1:" + Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64");
}

export function decrypt(stored: string): string {
  const raw = Buffer.from(stored.slice(3), "base64");
  const decipher = createDecipheriv("aes-256-gcm", key(), raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

// "AIza...xyz9" -> "…xyz9", so the settings page can show which key is saved without revealing it.
export function hint(plain: string | null): string | null {
  return plain ? `…${plain.slice(-4)}` : null;
}
