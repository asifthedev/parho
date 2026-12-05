import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AppError, checkOrigin, errorResponse, imageDataUrl, pageTranslation, readBody, sha256 } from "@/lib/api";
import { isAdminEmail } from "@/lib/admin";

const post = (body: string, headers: Record<string, string> = {}) =>
  new Request("http://localhost:3000/api/x", { method: "POST", body, headers: { "content-type": "application/json", ...headers } });

describe("readBody", () => {
  const schema = z.object({ n: z.number().int() });

  it("parses valid JSON", async () => {
    await expect(readBody(post('{"n":3}'), schema)).resolves.toEqual({ n: 3 });
  });

  it("rejects broken JSON with a 400, not a crash", async () => {
    await expect(readBody(post("not json"), schema)).rejects.toMatchObject({ status: 400 });
  });

  it("rejects the wrong shape with a readable message", async () => {
    await expect(readBody(post('{"n":"3"}'), schema)).rejects.toThrow(/Invalid request: n/);
  });

  it("rejects bodies over the limit with a 413", async () => {
    await expect(readBody(post(JSON.stringify({ n: 1, pad: "x".repeat(200) })), schema, 100)).rejects.toMatchObject({ status: 413 });
  });
});

describe("checkOrigin", () => {
  it("allows same-origin and origin-less requests", () => {
    expect(() => checkOrigin(post("{}", { origin: "http://localhost:3000" }))).not.toThrow();
    expect(() => checkOrigin(post("{}"))).not.toThrow();
  });

  it("blocks another website", () => {
    expect(() => checkOrigin(post("{}", { origin: "https://evil.example" }))).toThrow(AppError);
    expect(() => checkOrigin(post("{}", { "sec-fetch-site": "cross-site" }))).toThrow(AppError);
  });

  it("does not block GET requests", () => {
    const get = new Request("http://localhost:3000/api/x", { headers: { origin: "https://evil.example" } });
    expect(() => checkOrigin(get)).not.toThrow();
  });
});

describe("errorResponse", () => {
  it("shows AppError messages", async () => {
    const res = errorResponse(new AppError("Book not found.", 404));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "Book not found." });
  });

  it("hides internal errors", async () => {
    const res = errorResponse(new Error("Invalid `prisma.book.findMany()` invocation: secret details"));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toMatch(/prisma|secret/);
  });
});

describe("schemas", () => {
  it("only accepts real SHA-256 hashes", () => {
    expect(sha256.safeParse("a".repeat(64)).success).toBe(true);
    expect(sha256.safeParse("../../etc/passwd").success).toBe(false);
    expect(sha256.safeParse("A".repeat(64)).success).toBe(false);
  });

  it("only accepts JPEG data URLs as images", () => {
    expect(imageDataUrl.safeParse("data:image/jpeg;base64,AAAA").success).toBe(true);
    expect(imageDataUrl.safeParse("javascript:alert(1)").success).toBe(false);
    expect(imageDataUrl.safeParse("data:text/html;base64,PGgxPg==").success).toBe(false);
  });

  it("limits translation size", () => {
    const huge = { blocks: [{ type: "paragraph", text: "x".repeat(20_001) }], glossary: [] };
    expect(pageTranslation.safeParse(huge).success).toBe(false);
  });
});

describe("isAdminEmail", () => {
  it("matches listed, verified emails only", () => {
    expect(isAdminEmail("Admin@Example.com", true, "admin@example.com, other@x.com")).toBe(true);
    expect(isAdminEmail("admin@example.com", false, "admin@example.com")).toBe(false);
    expect(isAdminEmail("someone@example.com", true, "admin@example.com")).toBe(false);
  });

  it("never treats an empty list or email as admin", () => {
    expect(isAdminEmail("", true, "")).toBe(false);
    expect(isAdminEmail("a@b.c", true, " , ")).toBe(false);
  });
});
