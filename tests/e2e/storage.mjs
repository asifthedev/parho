// Storage limit test. Run the dev server with tiny limits first, for example (PowerShell):
//   $env:STORAGE_USER_LIMIT_MB="0.001"; npm run dev        (1 KB per user)
// then: node tests/e2e/storage.mjs
// Uses a throwaway @test.local user and removes it (and its R2 files) at the end.
import { createHash, createHmac, randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const app = process.argv[2] ?? process.cwd();
const base = "http://localhost:3000";
const require = createRequire(app + "/package.json");
const env = Object.fromEntries(
  readFileSync(app + "/.env.local", "utf8").split(/\r?\n/).filter((l) => l.includes("=") && !l.startsWith("#")).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).trim()]),
);
process.env.DATABASE_URL = env.DATABASE_URL;
const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();

const id = randomBytes(16).toString("hex");
await prisma.user.create({ data: { id, name: "storage", email: "storage-e2e@test.local", emailVerified: true } });
const token = randomBytes(24).toString("hex");
await prisma.session.create({ data: { id: randomBytes(16).toString("hex"), token, userId: id, expiresAt: new Date(Date.now() + 3600e3) } });
const cookie = `better-auth.session_token=${encodeURIComponent(`${token}.${createHmac("sha256", env.BETTER_AUTH_SECRET).update(token).digest("base64")}`)}`;
const call = async (path, init = {}) => {
  const res = await fetch(base + path, { ...init, headers: { "Content-Type": "application/json", Origin: base, cookie, ...(init.headers ?? {}) } });
  return { status: res.status, json: await res.json().catch(() => null) };
};
const pdf = (n, tag) => Buffer.concat([Buffer.from(`%PDF-1.4 ${tag} `), Buffer.alloc(n, 32)]);

async function add(buf, title) {
  const hash = createHash("sha256").update(buf).digest("hex");
  const r = await call("/api/books", { method: "POST", body: JSON.stringify({ id: hash, title, size: buf.length }) });
  if (r.status !== 200) return { hash, status: r.status, json: r.json };
  if (!r.json.uploadUrl) return { hash, status: 200, already: true };
  const put = await fetch(r.json.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: buf });
  const mark = await call(`/api/books/${hash}`, { method: "PATCH", body: JSON.stringify({ uploaded: true }) });
  return { hash, status: put.ok && mark.status === 200 ? 200 : mark.status };
}

try {
  console.log("status:", (await fetch(base + "/api/status").then((r) => r.json())));
  const a = await add(pdf(500, "a"), "Book A");
  console.log("book A (~500 B):", a.status);
  const usage1 = (await call("/api/usage")).json;
  console.log("usage after A:", usage1.storage);
  const b = await add(pdf(800, "b"), "Book B");
  console.log("book B (~800 B) over the limit:", b.status, b.json?.code, "|", b.json?.error);
  const re = await add(pdf(500, "a"), "Book A again");
  console.log("re-adding A (already counted):", re.status);
  console.log("delete A:", (await call(`/api/books/${a.hash}`, { method: "DELETE" })).status);
  console.log("usage after delete:", (await call("/api/usage")).json.storage);
  console.log("file of deleted A:", (await call(`/api/books/${a.hash}/file`)).status);
  const b2 = await add(pdf(800, "b"), "Book B");
  console.log("book B after freeing space:", b2.status);
  console.log("delete twice:", (await call(`/api/books/${a.hash}`, { method: "DELETE" })).status);
  console.log("delete someone else's / unknown book:", (await call(`/api/books/${"f".repeat(64)}`, { method: "DELETE" })).status);
} finally {
  const { S3Client, DeleteObjectCommand } = require("@aws-sdk/client-s3");
  const s3 = new S3Client({ region: "auto", endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY } });
  for (const bk of await prisma.book.findMany({ where: { userId: id } })) await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: bk.fileKey })).catch(() => {});
  for (const m of ["book", "ask", "conversation", "translation", "session", "userKeys"]) await prisma[m].deleteMany({ where: { userId: id } });
  await prisma.user.delete({ where: { id } });
  console.log("cleanup done");
  await prisma.$disconnect();
}
