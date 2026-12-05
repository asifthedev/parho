// Run: set ADMIN_EMAILS to include admin-e2e@test.local, npm run dev, then npm run test:e2e.
// Admin flow test against the local dev server, with two throwaway users (@test.local) and signed session cookies.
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

async function makeUser(email) {
  const id = randomBytes(16).toString("hex");
  await prisma.user.create({ data: { id, name: email.split("@")[0], email, emailVerified: true } });
  const token = randomBytes(24).toString("hex");
  await prisma.session.create({ data: { id: randomBytes(16).toString("hex"), token, userId: id, expiresAt: new Date(Date.now() + 3600e3) } });
  const sig = createHmac("sha256", env.BETTER_AUTH_SECRET).update(token).digest("base64");
  return { id, cookie: `better-auth.session_token=${encodeURIComponent(`${token}.${sig}`)}` };
}
const call = async (who, path, init = {}) => {
  const res = await fetch(base + path, { ...init, headers: { "Content-Type": "application/json", cookie: who.cookie, ...(init.headers ?? {}) } });
  return { status: res.status, json: await res.json().catch(() => null) };
};

const admin = await makeUser("admin-e2e@test.local");
const user = await makeUser("user-e2e@test.local");
try {
  console.log("me (admin):", (await call(admin, "/api/me")).json, "| me (user):", (await call(user, "/api/me")).json);

  const pdf = Buffer.from("%PDF-1.4\n% admin e2e " + Date.now());
  const hash = createHash("sha256").update(pdf).digest("hex");
  const add = await call(user, "/api/books", { method: "POST", body: JSON.stringify({ id: hash, title: "E2E Public Book", size: pdf.length }) });
  await fetch(add.json.uploadUrl, { method: "PUT", headers: { "Content-Type": "application/pdf" }, body: pdf });
  await call(user, `/api/books/${hash}`, { method: "PATCH", body: JSON.stringify({ uploaded: true }) });

  console.log("user -> admin books:", (await call(user, "/api/admin/books")).status);
  const list = await call(admin, "/api/admin/books");
  const book = list.json.books.find((b) => b.hash === hash);
  console.log("admin -> admin books:", list.status, "| sees user's book:", !!book, "| public:", book?.public);

  console.log("admin file before public:", (await call(admin, `/api/books/${hash}/file`)).status);
  console.log("make public:", (await call(admin, `/api/admin/books/${book.id}`, { method: "PATCH", body: JSON.stringify({ public: true }) })).json);
  const adminLib = await call(admin, "/api/books");
  console.log("admin library publicBooks:", adminLib.json.publicBooks.map((b) => b.title));
  const file = await call(admin, `/api/books/${hash}/file`);
  const bytes = Buffer.from(await (await fetch(file.json.url)).arrayBuffer());
  console.log("admin downloads public PDF:", file.status, bytes.equals(pdf) ? "same bytes" : "DIFFERENT");
  console.log("owner sees own book marked public:", (await call(user, "/api/books")).json.books.find((b) => b.id === hash)?.public);

  const users = await call(admin, "/api/admin/users");
  const u = users.json.users.find((x) => x.email === "user-e2e@test.local");
  console.log("admin users:", users.status, "| user row:", u && { books: u.books, keys: u.keys });
  console.log("user -> admin users:", (await call(user, "/api/admin/users")).status);

  console.log("make private:", (await call(admin, `/api/admin/books/${book.id}`, { method: "PATCH", body: JSON.stringify({ public: false }) })).json);
  console.log("admin library publicBooks after:", (await call(admin, "/api/books")).json.publicBooks.length, "| admin file after:", (await call(admin, `/api/books/${hash}/file`)).status);
  console.log("user -> make public:", (await call(user, `/api/admin/books/${book.id}`, { method: "PATCH", body: JSON.stringify({ public: true }) })).status);
} finally {
  const { S3Client, DeleteObjectCommand } = require("@aws-sdk/client-s3");
  const s3 = new S3Client({ region: "auto", endpoint: `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`, credentials: { accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY } });
  for (const who of [admin, user]) {
    for (const b of await prisma.book.findMany({ where: { userId: who.id } })) await s3.send(new DeleteObjectCommand({ Bucket: env.R2_BUCKET, Key: b.fileKey }));
    await prisma.book.deleteMany({ where: { userId: who.id } });
    await prisma.session.deleteMany({ where: { userId: who.id } });
    await prisma.user.delete({ where: { id: who.id } });
  }
  console.log("cleanup done | test users left:", await prisma.user.count({ where: { email: { endsWith: "@test.local" } } }));
  await prisma.$disconnect();
}
